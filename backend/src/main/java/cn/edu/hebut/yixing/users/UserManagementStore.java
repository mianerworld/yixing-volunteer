package cn.edu.hebut.yixing.users;

import java.util.ArrayList;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class UserManagementStore {
    public record Item(long id, String username, String displayName, String role, String status,
            String verificationStatus) { }
    private final JdbcTemplate db;

    public UserManagementStore(JdbcTemplate db) {
        this.db = db;
    }

    public Item item(long id) {
        return db.query("SELECT id,username,display_name,role,status,verification_status FROM user_account WHERE id=?",
                (rs, n) -> new Item(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getString(4),
                        rs.getString(5), rs.getString(6)), id).getFirst();
    }

    private String where(String role, String status, String keyword, List<Object> params) {
        String sql = " WHERE role IN ('VOLUNTEER','ORGANIZATION')";
        if (role != null) {
            sql += " AND role=?";
            params.add(role);
        }
        if (status != null) {
            sql += " AND status=?";
            params.add(status);
        }
        if (keyword != null) {
            sql += " AND (LOCATE(?,username)>0 OR LOCATE(?,display_name)>0)";
            params.add(keyword);
            params.add(keyword);
        }
        return sql;
    }

    public List<Item> page(String role, String status, String keyword, long offset, int size) {
        var params = new ArrayList<Object>();
        String sql = "SELECT id,username,display_name,role,status,verification_status FROM user_account"
                + where(role, status, keyword, params) + " ORDER BY id LIMIT ? OFFSET ?";
        params.add(size);
        params.add(offset);
        return db.query(sql, (rs, n) -> new Item(rs.getLong(1), rs.getString(2), rs.getString(3),
                rs.getString(4), rs.getString(5), rs.getString(6)), params.toArray());
    }

    public long count(String role, String status, String keyword) {
        var params = new ArrayList<Object>();
        String sql = "SELECT COUNT(*) FROM user_account" + where(role, status, keyword, params);
        return db.queryForObject(sql, Long.class, params.toArray());
    }

    public void edit(long id, String name, String status, boolean revoke) {
        db.update("UPDATE user_account SET display_name=?,status=?,token_version=token_version+? WHERE id=?",
                name, status, revoke ? 1 : 0, id);
    }

    public boolean linked(long id) {
        return db.queryForObject("SELECT (SELECT COUNT(*) FROM activity WHERE organization_id=?)"
                + "+(SELECT COUNT(*) FROM registration WHERE volunteer_id=? OR handled_by=?)"
                + "+(SELECT COUNT(*) FROM service_record WHERE confirmed_by=?)"
                + "+(SELECT COUNT(*) FROM activity_review_application WHERE reviewer_id=?)"
                + "+(SELECT COUNT(*) FROM activity_image i JOIN file_asset f ON i.file_id=f.id"
                + " WHERE f.owner_user_id=?)", Long.class, id, id, id, id, id, id) > 0;
    }

    public void archive(long id, long actor, String from, String to, String status, String reason, String profile) {
        db.update("INSERT INTO user_role_change(user_id,changed_by,from_role,to_role,"
                + "previous_verification_status,previous_rejection_reason,previous_profile_json) VALUES(?,?,?,?,?,?,?)",
                id, actor, from, to, status, reason, profile);
    }

    public void role(long id, String role) {
        db.update("DELETE FROM volunteer_profile WHERE user_id=?", id);
        db.update("DELETE FROM organization_profile WHERE user_id=?", id);
        db.update("UPDATE user_account SET role=?,verification_status='UNSUBMITTED',rejection_reason=NULL,"
                + "verification_revision=verification_revision+1,token_version=token_version+1 WHERE id=?", role, id);
    }
}
