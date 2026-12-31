package cn.yixing.deployment;

import java.nio.file.Files;
import java.nio.file.Path;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import static org.assertj.core.api.Assertions.assertThatThrownBy;

class StorageDirectoriesTest {
    @TempDir Path root;

    @Test
    void rejectsRelativePathsAndNestedStorage() {
        assertThatThrownBy(() -> new StorageDirectories("relative", root.resolve("image").toString()).run(null))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new StorageDirectories(root.toString(), root.resolve("image").toString()).run(null))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void rejectsSymbolicLinkAliases() throws Exception {
        Path proof = Files.createDirectory(root.resolve("proof"));
        Path alias = root.resolve("alias");
        Files.createSymbolicLink(alias, proof);
        assertThatThrownBy(() -> new StorageDirectories(proof.toString(), alias.toString()).run(null))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
