package cn.edu.hebut.yixing;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.security.servlet.UserDetailsServiceAutoConfiguration;

@SpringBootApplication(exclude = UserDetailsServiceAutoConfiguration.class)
public class YixingApplication {
    public static void main(String[] args) {
        SpringApplication.run(YixingApplication.class, args);
    }
}
