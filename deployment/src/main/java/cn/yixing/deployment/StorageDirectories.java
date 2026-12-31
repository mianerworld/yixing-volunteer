package cn.yixing.deployment;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermissions;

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

    private static Path directory(String name) throws IOException {
        if (name.isBlank() || !Path.of(name).isAbsolute()) {
            throw new IllegalArgumentException("Upload directories must be explicit absolute paths");
        }
        Path path = Path.of(name);
        Files.createDirectories(path);
        Path real = path.toRealPath();
        if (Files.getFileStore(real).supportsFileAttributeView("posix")) {
            Files.setPosixFilePermissions(real, PosixFilePermissions.fromString("rwx------"));
        }
        return real;
    }

    @Override
    public void run(ApplicationArguments args) throws IOException {
        Path proof = directory(proofs);
        Path image = directory(images);
        if (proof.startsWith(image) || image.startsWith(proof)) {
            throw new IllegalArgumentException("Proof and image storage must be separate directories");
        }
    }
}
