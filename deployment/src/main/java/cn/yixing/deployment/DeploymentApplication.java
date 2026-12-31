package cn.yixing.deployment;

import org.apache.ibatis.annotations.Mapper;
import org.mybatis.spring.annotation.MapperScan;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.security.servlet.UserDetailsServiceAutoConfiguration;

@SpringBootApplication(scanBasePackages = {"cn.edu.hebut.yixing", "cn.yixing.participation", "cn.yixing.deployment"},
        exclude = UserDetailsServiceAutoConfiguration.class)
@MapperScan(basePackages = {"cn.edu.hebut.yixing", "cn.yixing.participation.mapper"},
        annotationClass = Mapper.class)
public class DeploymentApplication {
    public static void main(String[] args) {
        if (args.length == 2 && "--initialize-demo-passwords".equals(args[0])) {
            DemoPasswords.initialize(args[1]);
            return;
        }
        if (args.length == 2 && "--database-identity".equals(args[0])) {
            DatabaseIdentity.print(args[1]);
            return;
        }
        SpringApplication.run(DeploymentApplication.class, args);
    }
}
