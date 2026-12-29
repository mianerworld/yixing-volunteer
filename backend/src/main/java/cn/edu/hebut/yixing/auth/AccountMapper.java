package cn.edu.hebut.yixing.auth;

import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface AccountMapper {
    String COLUMNS = "id, username, password_hash, display_name, role, status, token_version, verification_status";

    @Select("SELECT " + COLUMNS + " FROM user_account WHERE username = #{username}")
    Account byUsername(String username);

    @Select("SELECT " + COLUMNS + " FROM user_account WHERE id = #{id}")
    Account byId(long id);

    @Insert("INSERT INTO user_account (username,password_hash,display_name,role) "
            + "VALUES (#{username},#{hash},#{username},#{role})")
    int insert(@Param("username") String username, @Param("hash") String hash, @Param("role") String role);
}
