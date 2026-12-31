package cn.yixing.deployment;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermissions;
import java.util.ArrayDeque;
import java.util.Set;
import java.nio.file.attribute.PosixFilePermission;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

@Component
public class StorageDirectories implements ApplicationRunner {
    private final String proofs;
    private final String images;

    public StorageDirectories(@Value("${verification.proofs.directory}") String proofs,
            @Value("${yixing.activity-images.directory}") String images) {
        this.proofs = proofs;
        this.images = images;
    }

    private static final Set<PosixFilePermission> PRIVATE = PosixFilePermissions.fromString("rwx------");

    private static Path candidate(String name) throws IOException {
        if (name.isBlank() || !Path.of(name).isAbsolute()) {
            throw new IllegalArgumentException("Upload directories must be explicit absolute paths");
        }
        Path existing = Path.of(name).normalize();
        var missing = new ArrayDeque<Path>();
        while (!Files.exists(existing, LinkOption.NOFOLLOW_LINKS)) {
            missing.addFirst(existing.getFileName());
            existing = existing.getParent();
        }
        Path real = existing.toRealPath();
        for (Path part : missing) {
            real = real.resolve(part);
        }
        return real;
    }

    private static void validate(Path path) throws IOException {
        if (!Files.exists(path)) {
            return;
        }
        if (!Files.isDirectory(path)) {
            throw new IllegalArgumentException("Storage path must be a directory");
        }
        if (Files.getFileStore(path).supportsFileAttributeView("posix")
                && !Files.getPosixFilePermissions(path).equals(PRIVATE)) {
            throw new IllegalArgumentException("Existing storage must have owner-only permissions (700)");
        }
    }

    private static void create(Path path) throws IOException {
        Path ancestor = path;
        while (!Files.exists(ancestor)) {
            ancestor = ancestor.getParent();
        }
        if (Files.getFileStore(ancestor).supportsFileAttributeView("posix")) {
            // Attributes apply only to newly created directories, never chmod an existing target.
            Files.createDirectories(path, PosixFilePermissions.asFileAttribute(PRIVATE));
        } else {
            Files.createDirectories(path);
        }
        validate(path);
    }

    @Override
    public void run(ApplicationArguments args) throws IOException {
        Path proof = candidate(proofs);
        Path image = candidate(images);
        if (proof.startsWith(image) || image.startsWith(proof)) {
            throw new IllegalArgumentException("Proof and image storage must be separate directories");
        }
        // Validate both destinations before creating anything or modifying filesystem state.
        validate(proof);
        validate(image);
        create(proof);
        create(image);
    }
}
