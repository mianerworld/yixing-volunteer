package cn.edu.hebut.yixing.profile;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class ProfileStore {
    public record View(long id, String username, String displayName, String contact,
            String role, String status, String verificationStatus) { }
    private final JdbcTemplate db;

    public ProfileStore(JdbcTemplate db) {
        this.db = db;
    }

    public View view(long id) {
        return db.queryForObject("SELECT id,username,display_name,contact,role,status,verification_status "
                + "FROM user_account WHERE id=?", (rs, n) -> new View(rs.getLong(1), rs.getString(2),
                        rs.getString(3), rs.getString(4), rs.getString(5), rs.getString(6), rs.getString(7)), id);
    }

    public void update(long id, boolean nameChanged, String name, boolean contactChanged, String contact) {
        db.update("UPDATE user_account SET display_name=CASE WHEN ? THEN ? ELSE display_name END,"
                + "contact=CASE WHEN ? THEN ? ELSE contact END WHERE id=?",
                nameChanged, name, contactChanged, contact, id);
    }
}
