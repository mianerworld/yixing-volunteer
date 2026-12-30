package cn.edu.hebut.yixing.verification;

import cn.edu.hebut.yixing.common.ApiResponse;
import cn.edu.hebut.yixing.common.RequestIdFilter;
import cn.edu.hebut.yixing.security.CurrentUserProvider;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.constraints.Min;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
public class ProofController {
    private final ProofService files;
    private final CurrentUserProvider users;

    public ProofController(ProofService files, CurrentUserProvider users) {
        this.files = files;
        this.users = users;
    }

    @PostMapping(value = "/api/files/proofs", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<ProofService.Uploaded> upload(@RequestParam("file") MultipartFile file,
            HttpServletRequest request) {
        return ApiResponse.success(files.upload(users.requireCurrentUser(), file), RequestIdFilter.requestId(request));
    }

    @GetMapping("/api/files/proofs/{id}")
    public ResponseEntity<byte[]> read(@PathVariable @Min(1) long id) {
        var content = files.read(users.requireCurrentUser(), id);
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(content.mime()))
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .header("X-Content-Type-Options", "nosniff")
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment().filename(content.filename()).build().toString())
                .body(content.bytes());
    }
}
