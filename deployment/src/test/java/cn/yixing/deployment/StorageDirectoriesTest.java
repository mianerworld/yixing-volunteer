package cn.yixing.deployment;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.AccessDeniedException;
import java.util.Locale;
import java.nio.file.FileSystemException;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermissions;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

class StorageDirectoriesTest {
    @TempDir Path root;

    @Test
    void rejectsRelativePathsAndNestedStorageWithoutCreatingChildren() {
        assertThatThrownBy(() -> new StorageDirectories("relative", root.resolve("image").toString()).run(null))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new StorageDirectories(root.toString(), root.resolve("image").toString()).run(null))
                .isInstanceOf(IllegalArgumentException.class);
        assertThat(Files.exists(root.resolve("image"))).isFalse();
    }

    private Path alias(Path target) throws IOException {
        Path link = root.resolve("alias");
        try {
            return Files.createSymbolicLink(link, target);
        } catch (FileSystemException unavailable) {
            String reason = String.valueOf(unavailable.getReason()).toLowerCase(Locale.ROOT);
            boolean expected = unavailable instanceof AccessDeniedException
                    || reason.contains("privilege") || reason.contains("permission")
                    || reason.contains("not permitted") || reason.contains("not supported")
                    || reason.contains("权限") || reason.contains("特权") || reason.contains("不支持");
            if (!expected) {
                throw unavailable;
            }
            assumeTrue(false, "Symbolic links unavailable or not permitted: " + unavailable.getMessage());
            throw new IllegalStateException("Unreachable");
        } catch (UnsupportedOperationException | SecurityException unavailable) {
            assumeTrue(false, "Symbolic links unavailable or not permitted: "
                    + unavailable.getClass().getSimpleName() + ": " + unavailable.getMessage());
            throw new IllegalStateException("Unreachable");
        }
    }

    @Test
    void rejectsSymbolicLinkAliases() throws Exception {
        Path proof = Files.createDirectory(root.resolve("proof"));
        Path link = alias(proof);
        assertThatThrownBy(() -> new StorageDirectories(proof.toString(), link.toString()).run(null))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void createsDedicatedDirectoriesAndAcceptsThemOnRestart() throws Exception {
        Path proof = root.resolve("private/proof"), image = root.resolve("images");
        var storage = new StorageDirectories(proof.toString(), image.toString());
        storage.run(null);
        storage.run(null);
        assertThat(Files.isDirectory(proof)).isTrue();
        assertThat(Files.isDirectory(image)).isTrue();
        if (Files.getFileStore(root).supportsFileAttributeView("posix")) {
            assertThat(Files.getPosixFilePermissions(proof)).isEqualTo(PosixFilePermissions.fromString("rwx------"));
            assertThat(Files.getPosixFilePermissions(image)).isEqualTo(PosixFilePermissions.fromString("rwx------"));
        }
    }

    @Test
    void rejectsExistingPermissionsWithoutChmodOrCreatingOtherDirectory() throws Exception {
        assumeTrue(Files.getFileStore(root).supportsFileAttributeView("posix"), "POSIX permissions unavailable");
        Path proof = Files.createDirectory(root.resolve("proof")), image = root.resolve("images");
        var original = PosixFilePermissions.fromString("rwxr-xr-x");
        Files.setPosixFilePermissions(proof, original);
        assertThatThrownBy(() -> new StorageDirectories(proof.toString(), image.toString()).run(null))
                .isInstanceOf(IllegalArgumentException.class);
        assertThat(Files.getPosixFilePermissions(proof)).isEqualTo(original);
        assertThat(Files.exists(image)).isFalse();
        assertThatThrownBy(() -> new StorageDirectories(proof.toString(), proof.resolve("child").toString()).run(null))
                .isInstanceOf(IllegalArgumentException.class);
        assertThat(Files.getPosixFilePermissions(proof)).isEqualTo(original);
        assertThat(Files.exists(proof.resolve("child"))).isFalse();
    }

    @Test
    void aliasRejectionPreservesTargetPermissions() throws Exception {
        assumeTrue(Files.getFileStore(root).supportsFileAttributeView("posix"), "POSIX permissions unavailable");
        Path proof = Files.createDirectory(root.resolve("proof"));
        var original = PosixFilePermissions.fromString("rwxr-xr-x");
        Files.setPosixFilePermissions(proof, original);
        Path link = alias(proof);
        assertThatThrownBy(() -> new StorageDirectories(proof.toString(), link.resolve("child").toString()).run(null))
                .isInstanceOf(IllegalArgumentException.class);
        assertThat(Files.getPosixFilePermissions(proof)).isEqualTo(original);
        assertThat(Files.exists(proof.resolve("child"))).isFalse();
    }
}
