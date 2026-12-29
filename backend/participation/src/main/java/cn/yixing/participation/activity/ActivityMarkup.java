package cn.yixing.participation.activity;

import org.jsoup.Jsoup;
import org.jsoup.safety.Safelist;
import java.util.List;
import cn.yixing.participation.service.Problem;

final class ActivityMarkup {
    private ActivityMarkup() {}

    static String clean(String html) {
        if (html == null) return null;
        var document = Jsoup.parseBodyFragment(html);
        document.select("img").stream().filter(image -> !image.attr("src")
                .matches("/api/files/activity-images/[1-9][0-9]{0,18}")).forEach(org.jsoup.nodes.Element::remove);
        return Jsoup.clean(document.body().html(), new Safelist()
                .addTags("p", "br", "strong", "b", "ul", "ol", "li", "img")
                .addAttributes("img", "src", "alt").preserveRelativeLinks(true));
    }

    static List<Long> references(String html) {
        if (html == null) return List.of();
        return Jsoup.parseBodyFragment(html).select("img").stream().map(image -> {
            String src = image.attr("src");
            if (!src.matches("/api/files/activity-images/[1-9][0-9]{0,18}")) {
                throw new Problem(400, "INVALID_IMAGE", "只允许引用已上传的平台活动图片");
            }
            try { return Long.parseLong(src.substring(src.lastIndexOf('/') + 1)); }
            catch (NumberFormatException error) { throw Problem.invalid(); }
        }).distinct().toList();
    }

    static String summary(String html) {
        String clean = clean(html);
        if (clean == null) return null;
        var body = Jsoup.parseBodyFragment(clean).body();
        boolean text = body.text().codePoints().anyMatch(value -> !Character.isWhitespace(value)
                && !Character.isSpaceChar(value) && Character.getType(value) != Character.FORMAT);
        return text || !body.select("img").isEmpty() ? clean : null;
    }
}
