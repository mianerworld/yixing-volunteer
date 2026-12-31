package cn.yixing.participation.activity;

import cn.yixing.participation.controller.Api;
import cn.yixing.participation.controller.ParticipationController;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
public class ActivityImageController {
    private final ActivityImages images;
    public ActivityImageController(ActivityImages images) { this.images = images; }

    @PostMapping(value = "/api/files/activity-images", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<Api> upload(@AuthenticationPrincipal Jwt jwt,
                                      @RequestParam String purpose, @RequestParam MultipartFile file) {
        return ResponseEntity.status(201).body(Api.ok(images.upload(ParticipationController.identity(jwt), purpose, file)));
    }

    @GetMapping("/api/files/activity-images/{id}")
    public ResponseEntity<byte[]> read(@AuthenticationPrincipal Jwt jwt, @PathVariable long id) {
        var image = images.read(jwt == null ? null : ParticipationController.identity(jwt), id);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).header("X-Content-Type-Options", "nosniff")
                .contentType(MediaType.parseMediaType(image.mimeType())).body(image.bytes());
    }
}
