package cn.yixing.participation.activity;

import org.jsoup.Jsoup;
import org.jsoup.safety.Safelist;

final class ActivityMarkup {
    private ActivityMarkup() {}

    static String clean(String html) {
        return html == null ? null : Jsoup.clean(html, new Safelist()
                .addTags("p", "br", "strong", "b", "ul", "ol", "li"));
    }
}
