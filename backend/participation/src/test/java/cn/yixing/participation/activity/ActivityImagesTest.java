package cn.yixing.participation.activity;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;

import cn.yixing.participation.service.ParticipationService;
import cn.yixing.participation.service.Problem;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.util.List;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;

class ActivityImagesTest {
    private byte[] image(String format) throws Exception {
        var bytes = new ByteArrayOutputStream();
        var writer = ImageIO.getImageWritersByFormatName(format).next();
        try (var output = new javax.imageio.stream.MemoryCacheImageOutputStream(bytes)) {
            writer.setOutput(output);
            writer.write(new BufferedImage(3, 3, BufferedImage.TYPE_INT_RGB));
        } finally { writer.dispose(); }
        return bytes.toByteArray();
    }

    @Test void decodesAndReencodesJpegAndPngWithoutTrailingPayload() throws Exception {
        for (String format : List.of("jpeg", "png")) {
            byte[] original = image(format);
            byte[] tainted = java.util.Arrays.copyOf(original, original.length + 32);
            System.arraycopy("<script>alert(1)</script>".getBytes(), 0, tainted, original.length, 25);
            var result = ActivityImages.decode(new MockMultipartFile("file", "same-name.exe", "image/" + format, tainted));
            assertEquals("image/" + format, result.mimeType());
            assertArrayEquals(original, result.bytes());
        }
    }

    @Test void rejectsEmptyOversizeSpoofedAndUnsupportedImages() throws Exception {
        assertEquals(400, assertThrows(Problem.class, () -> ActivityImages.decode(
                new MockMultipartFile("file", new byte[0]))).status);
        assertEquals(413, assertThrows(Problem.class, () -> ActivityImages.decode(
                new MockMultipartFile("file", new byte[ActivityImages.MAX_BYTES + 1]))).status);
        assertEquals(415, assertThrows(Problem.class, () -> ActivityImages.decode(
                new MockMultipartFile("file", "x.jpg", "image/jpeg", image("png")))).status);
        for (String text : List.of("<svg onload='alert(1)'/>", "not an image")) {
            assertEquals(415, assertThrows(Problem.class, () -> ActivityImages.decode(
                    new MockMultipartFile("file", "x.png", "image/png", text.getBytes()))).status);
        }
    }

    @Test void onlyCanonicalPlatformImagesSurviveWithSafeFormatting() {
        String clean = ActivityMarkup.clean("<p onclick='x()'><strong>正文</strong></p><ul><li>条目</li></ul>"
                + "<img src='/api/files/activity-images/17' onerror='x()'><script>x()</script>");
        assertTrue(clean.contains("<strong>正文</strong>"));
        assertTrue(clean.contains("<li>条目</li>"));
        assertTrue(clean.contains("src=\"/api/files/activity-images/17\""));
        assertFalse(clean.contains("onclick"));
        assertFalse(clean.contains("script"));
        assertEquals(List.of(17L), ActivityMarkup.references(clean + clean));
        for (String src : List.of("https://example.org/x.png", "data:image/png;base64,AA", "javascript:x()", "/api/files/proofs/17", "/api/files/activity-images/9223372036854775808")) {
            assertEquals(400, assertThrows(Problem.class, () -> ActivityMarkup.references("<img src='" + src + "'>")).status);
        }
        assertEquals(List.of(), ActivityMarkup.references(null));
        assertFalse(ActivityMarkup.clean("<img src='https://example.org/x.png'>").contains("img"));
    }

    @Test void invalidPurposeFailsBeforeDiskOrMetadataWrite() {
        var jdbc = mock(JdbcTemplate.class);
        var users = mock(ParticipationService.class);
        var files = new ActivityImages(jdbc, users, "");
        assertEquals(400, assertThrows(Problem.class, () -> files.upload(
                new ParticipationService.Identity(21, 0), "PROOF", new MockMultipartFile("file", new byte[0]))).status);
        verifyNoInteractions(jdbc);
        assertEquals(400, assertThrows(Problem.class, () -> files.read(null, 0)).status);
    }

    @Test void rejectsExcessiveDimensionsBeforeAllocatingDecodedPixels() throws Exception {
        byte[] png = image("png");
        var buffer = java.nio.ByteBuffer.wrap(png);
        buffer.putInt(16, 5000).putInt(20, 5000);
        var crc = new java.util.zip.CRC32();
        crc.update(png, 12, 17);
        buffer.putInt(29, (int) crc.getValue());
        assertEquals(400, assertThrows(Problem.class, () -> ActivityImages.decode(
                new MockMultipartFile("file", "large.png", "image/png", png))).status);
    }

    @Test void missingOrRelativeStorageConfigurationFailsClosed() throws Exception {
        for (String directory : List.of("", "relative/images")) {
            var jdbc = mock(JdbcTemplate.class);
            var files = new ActivityImages(jdbc, mock(ParticipationService.class), directory);
            assertEquals(503, assertThrows(Problem.class, () -> files.upload(
                    new ParticipationService.Identity(21, 0), "DESCRIPTION",
                    new MockMultipartFile("file", "valid.png", "image/png", image("png")))).status);
            verifyNoInteractions(jdbc);
        }
    }

    @Test void emptyLegacySummaryIsNotPresentedAsPublishedButPlatformImageCountsAsContent() {
        for (String html : List.of("<p>&nbsp;\u200b<br></p>", "<script>x()</script>",
                "<img src='/api/files/proofs/1'>")) {
            assertEquals(null, ActivityMarkup.summary(html));
        }
        assertEquals("<img src=\"/api/files/activity-images/17\">",
                ActivityMarkup.summary("<img src='/api/files/activity-images/17'>"));
    }
}
