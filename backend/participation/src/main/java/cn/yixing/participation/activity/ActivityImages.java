package cn.yixing.participation.activity;

import cn.yixing.participation.service.ParticipationService;
import cn.yixing.participation.service.ParticipationService.Identity;
import cn.yixing.participation.service.Problem;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.List;
import java.util.UUID;
import javax.imageio.ImageIO;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;

@Service
public class ActivityImages {
    public record Uploaded(long fileId, String readPath) {}
    public record Content(byte[] bytes, String mimeType) {}
    private record Asset(long id, long owner, String purpose, String key, String mime) {}
    static final int MAX_BYTES = 5 * 1024 * 1024;
    private final JdbcTemplate jdbc;
    private final ParticipationService users;
    private final String directory;

    public ActivityImages(JdbcTemplate jdbc, ParticipationService users,
                          @Value("${yixing.activity-images.directory:}") String directory) {
        this.jdbc = jdbc;
        this.users = users;
        this.directory = directory;
    }

    private Path root() {
        if (directory.isBlank() || !Path.of(directory).isAbsolute()) {
            throw new Problem(503, "IMAGE_STORAGE_UNAVAILABLE", "活动图片存储尚未配置");
        }
        return Path.of(directory).normalize();
    }

    private Asset asset(long id) {
        return jdbc.query("SELECT id,owner_user_id,purpose,storage_key,mime_type FROM file_asset WHERE id=?",
                (rs, row) -> new Asset(rs.getLong(1), rs.getLong(2), rs.getString(3), rs.getString(4),
                        rs.getString(5)), id).stream().findFirst().orElse(null);
    }

    static Content decode(MultipartFile file) {
        if (file.isEmpty()) throw new Problem(400, "EMPTY_IMAGE", "请选择非空图片");
        if (file.getSize() > MAX_BYTES) throw new Problem(413, "IMAGE_TOO_LARGE", "图片不能超过 5 MiB");
        try {
            byte[] bytes = file.getBytes();
            if (bytes.length > MAX_BYTES) throw new Problem(413, "IMAGE_TOO_LARGE", "图片不能超过 5 MiB");
            // Byte-array streams avoid ImageIO's default disk cache outside the configured D-drive directory.
            try (var input = new javax.imageio.stream.MemoryCacheImageInputStream(new ByteArrayInputStream(bytes))) {
                var readers = ImageIO.getImageReaders(input);
                if (!readers.hasNext()) throw unsupported();
                var reader = readers.next();
                try {
                    String format = reader.getFormatName().toLowerCase(java.util.Locale.ROOT);
                    if (!List.of("png", "jpeg", "jpg").contains(format)) throw unsupported();
                    String mime = format.equals("png") ? "image/png" : "image/jpeg";
                    if (!mime.equals(file.getContentType())) throw unsupported();
                    reader.setInput(input, true, true);
                    int width = reader.getWidth(0), height = reader.getHeight(0);
                    if (width < 1 || height < 1 || (long) width * height > 16000000L) {
                        throw new Problem(400, "IMAGE_DIMENSIONS", "图片总像素不得超过 1600 万");
                    }
                    BufferedImage image = reader.read(0);
                    if (image == null) throw unsupported();
                    var output = new ByteArrayOutputStream();
                    var writers = ImageIO.getImageWritersByFormatName(format.equals("png") ? "png" : "jpeg");
                    var writer = writers.next();
                    try (var stream = new javax.imageio.stream.MemoryCacheImageOutputStream(output)) {
                        writer.setOutput(stream);
                        writer.write(image);
                    } finally { writer.dispose(); }
                    if (output.size() > MAX_BYTES) throw new Problem(413, "IMAGE_TOO_LARGE", "重新编码后的图片超过 5 MiB");
                    return new Content(output.toByteArray(), mime);
                } finally { reader.dispose(); }
            }
        } catch (IOException | IllegalArgumentException error) { throw unsupported(); }
    }

    private static Problem unsupported() {
        return new Problem(415, "UNSUPPORTED_IMAGE", "仅支持内容与类型一致、可解码的 JPEG 或 PNG");
    }

    @Transactional
    public Uploaded upload(Identity identity, String purpose, MultipartFile file) {
        users.require(identity, "ORGANIZATION", true);
        if (!List.of("DESCRIPTION", "SUMMARY").contains(purpose)) throw Problem.invalid();
        Content content = decode(file);
        String filename = UUID.randomUUID() + (content.mimeType().equals("image/png") ? ".png" : ".jpg");
        Path target = root().resolve(filename);
        boolean created = false;
        try {
            Files.createDirectories(root());
            try (var output = Files.newOutputStream(target, StandardOpenOption.CREATE_NEW)) {
                created = true;
                output.write(content.bytes());
            }
        } catch (IOException error) {
            if (created) {
                try { Files.deleteIfExists(target); }
                catch (IOException cleanup) { error.addSuppressed(cleanup); }
            }
            throw new Problem(503, "IMAGE_STORAGE_UNAVAILABLE", "图片保存失败，请稍后重试");
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCompletion(int status) {
                if (status != STATUS_COMMITTED) {
                    try { Files.deleteIfExists(target); }
                    catch (IOException error) { org.slf4j.LoggerFactory.getLogger(ActivityImages.class)
                            .warn("Rolled-back activity image cleanup failed"); }
                }
            }
        });
        jdbc.update("INSERT INTO file_asset(owner_user_id,purpose,storage_key,mime_type) VALUES(?,?,?,?)",
                identity.id(), purpose, "activity/" + filename, content.mimeType());
        long id = jdbc.queryForObject("SELECT LAST_INSERT_ID()", Long.class);
        return new Uploaded(id, "/api/files/activity-images/" + id);
    }

    public void validate(long owner, String purpose, String html) {
        for (long id : ActivityMarkup.references(html)) {
            Asset image = asset(id);
            if (image == null) throw Problem.missing();
            if (image.owner() != owner || !purpose.equals(image.purpose())) throw Problem.forbidden();
        }
    }

    public void replace(long activityId, long versionId, long owner, String html) {
        validate(owner, "DESCRIPTION", html);
        jdbc.update("DELETE FROM activity_image WHERE activity_id=? AND version_id=?", activityId, versionId);
        for (long id : ActivityMarkup.references(html)) {
            jdbc.update("INSERT INTO activity_image(activity_id,version_id,file_id) VALUES(?,?,?)", activityId, versionId, id);
        }
    }

    public void replaceSummary(long activityId, long owner, String html) {
        validate(owner, "SUMMARY", html);
        jdbc.update("DELETE FROM activity_image WHERE activity_id=? AND version_id IS NULL", activityId);
        for (long id : ActivityMarkup.references(html)) {
            jdbc.update("INSERT INTO activity_image(activity_id,version_id,file_id) VALUES(?,NULL,?)", activityId, id);
        }
    }

    @Transactional
    public Content read(Identity identity, long id) {
        if (id < 1) throw Problem.invalid();
        Asset image = asset(id);
        if (image == null || !List.of("DESCRIPTION", "SUMMARY").contains(image.purpose())) throw Problem.missing();
        boolean published = jdbc.queryForObject("""
                SELECT COUNT(*) FROM activity_image i JOIN activity a ON a.id=i.activity_id
                WHERE i.file_id=? AND (i.version_id=a.effective_version_id
                  OR (i.version_id IS NULL AND a.effective_version_id IS NOT NULL AND a.summary_html IS NOT NULL))
                """, Integer.class, id) > 0;
        if (!published) {
            if (identity == null) throw Problem.unauthorized();
            var user = users.require(identity, null, false);
            if (!"ADMIN".equals(user.role()) && user.id() != image.owner()) throw Problem.forbidden();
        }
        if (!image.key().matches("activity/[a-f0-9-]{36}\\.(png|jpg)")) throw Problem.missing();
        Path path = root().resolve(image.key().substring("activity/".length()));
        try { return new Content(Files.readAllBytes(path), image.mime()); }
        catch (IOException error) { throw Problem.missing(); }
    }
}
