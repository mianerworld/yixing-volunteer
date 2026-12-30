package cn.edu.hebut.yixing.verification;

import cn.edu.hebut.yixing.common.ApiError;
import cn.edu.hebut.yixing.common.BusinessException;
import cn.edu.hebut.yixing.security.CurrentUser;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermissions;
import java.util.List;
import java.util.UUID;
import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageInputStream;
import javax.imageio.stream.MemoryCacheImageOutputStream;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;

@Service
public class ProofService {
    public record Uploaded(long proofId) { }
    public record Content(byte[] bytes, String mime, String filename) { }
    private final VerificationStore db;
    private final String directory;
    private final long limit;

    public ProofService(VerificationStore db, @Value("${verification.proofs.directory:}") String directory,
            @Value("${verification.proofs.max-bytes:0}") long limit) {
        this.db = db;
        this.directory = directory;
        this.limit = limit;
    }

    private Path root() {
        if (directory.isBlank() || !Path.of(directory).isAbsolute() || limit < 1 || limit > 5242880) {
            throw new BusinessException(ApiError.PROOF_STORAGE_UNAVAILABLE);
        }
        return Path.of(directory).normalize();
    }

    Content decode(MultipartFile file) {
        if (file.isEmpty()) {
            throw new BusinessException(ApiError.BAD_REQUEST);
        }
        if (file.getSize() > limit) {
            throw new BusinessException(ApiError.FILE_TOO_LARGE);
        }
        try (var input = new MemoryCacheImageInputStream(new ByteArrayInputStream(file.getBytes()))) {
            var readers = ImageIO.getImageReaders(input);
            if (!readers.hasNext()) {
                throw new BusinessException(ApiError.UNSUPPORTED_PROOF);
            }
            var reader = readers.next();
            try {
                String format = reader.getFormatName().toLowerCase(java.util.Locale.ROOT);
                if (!List.of("png", "jpeg", "jpg").contains(format)) {
                    throw new BusinessException(ApiError.UNSUPPORTED_PROOF);
                }
                String mime = format.equals("png") ? "image/png" : "image/jpeg";
                if (!mime.equals(file.getContentType())) {
                    throw new BusinessException(ApiError.UNSUPPORTED_PROOF);
                }
                reader.setInput(input, true, true);
                int width = reader.getWidth(0), height = reader.getHeight(0);
                if (width < 1 || height < 1 || (long) width * height > 16000000) {
                    throw new BusinessException(ApiError.BAD_REQUEST);
                }
                var image = reader.read(0);
                var bytes = new ByteArrayOutputStream();
                var writer = ImageIO.getImageWritersByFormatName(format.equals("png") ? "png" : "jpeg").next();
                try (var output = new MemoryCacheImageOutputStream(bytes)) {
                    writer.setOutput(output);
                    writer.write(image);
                } finally {
                    writer.dispose();
                }
                if (bytes.size() > limit) {
                    throw new BusinessException(ApiError.FILE_TOO_LARGE);
                }
                return new Content(bytes.toByteArray(), mime, format.equals("png") ? ".png" : ".jpg");
            } finally {
                reader.dispose();
            }
        } catch (IOException | IllegalArgumentException exception) {
            throw new BusinessException(ApiError.UNSUPPORTED_PROOF);
        }
    }

    @Transactional
    public Uploaded upload(CurrentUser user, MultipartFile file) {
        var owner = db.require(user, true);
        if (!"ORGANIZATION".equals(owner.role())) {
            throw new BusinessException(ApiError.FORBIDDEN);
        }
        Path root = root();
        Content content = decode(file);
        String filename = UUID.randomUUID() + content.filename();
        Path target = root.resolve(filename);
        boolean created = false;
        try {
            Files.createDirectories(root);
            if (root.getFileSystem().supportedFileAttributeViews().contains("posix")) {
                Files.createFile(target, PosixFilePermissions.asFileAttribute(
                        PosixFilePermissions.fromString("rw-------")));
            } else {
                Files.createFile(target);
            }
            created = true;
            Files.write(target, content.bytes());
        } catch (IOException exception) {
            if (created) {
                remove(target);
            }
            throw new BusinessException(ApiError.PROOF_STORAGE_UNAVAILABLE);
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCompletion(int status) {
                if (status != STATUS_COMMITTED) {
                    remove(target);
                }
            }
        });
        return new Uploaded(db.asset(owner.id(), "proof/" + filename, content.mime()));
    }

    private void remove(Path path) {
        try {
            Files.deleteIfExists(path);
        } catch (IOException exception) {
            org.slf4j.LoggerFactory.getLogger(ProofService.class).warn("Rolled-back proof cleanup failed");
        }
    }

    @Transactional(readOnly = true)
    public Content read(CurrentUser user, long id) {
        var actor = db.require(user, false);
        var file = db.asset(id);
        if (id < 1 || file == null || !"PROOF".equals(file.purpose())) {
            throw new BusinessException(ApiError.NOT_FOUND);
        }
        if (actor.id() != file.owner() && !"ADMIN".equals(actor.role())) {
            throw new BusinessException(ApiError.FORBIDDEN);
        }
        if (!file.key().matches("proof/[a-f0-9-]{36}\\.(png|jpg)")
                || !List.of("image/png", "image/jpeg").contains(file.mime())) {
            throw new BusinessException(ApiError.NOT_FOUND);
        }
        try {
            Path path = root().resolve(file.key().substring(6));
            if (Files.isSymbolicLink(path) || Files.size(path) > limit) {
                throw new BusinessException(ApiError.NOT_FOUND);
            }
            return new Content(Files.readAllBytes(path), file.mime(), "proof-" + id
                    + (file.mime().equals("image/png") ? ".png" : ".jpg"));
        } catch (IOException exception) {
            throw new BusinessException(ApiError.NOT_FOUND);
        }
    }
}
