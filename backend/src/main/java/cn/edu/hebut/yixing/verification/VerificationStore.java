package cn.edu.hebut.yixing.verification;

import cn.edu.hebut.yixing.common.ApiError;
import cn.edu.hebut.yixing.common.BusinessException;
import cn.edu.hebut.yixing.security.CurrentUser;
import java.util.List;
import java.sql.Statement;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class VerificationStore {
    public record State(long id, String username, String role, String status, long tokenVersion,
            String verificationStatus, String rejectionReason, long revision) { }
    public record Details(long userId, String role, String verificationStatus, String rejectionReason, long revision,
            String realName, String studentNumber, String organizationName, String leaderName, Long proofId) { }
    public record Asset(long id, long owner, String purpose, String key, String mime) { }
    private final JdbcTemplate db;

    public VerificationStore(JdbcTemplate db) {
        this.db = db;
    }

    public State state(long id, boolean lock) {
        return db.query("SELECT id,username,role,status,token_version,verification_status,rejection_reason,"
                + "verification_revision FROM user_account WHERE id=?" + (lock ? " FOR UPDATE" : ""),
                (rs, n) -> new State(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getString(4),
                        rs.getLong(5), rs.getString(6), rs.getString(7), rs.getLong(8)), id)
                .stream().findFirst().orElse(null);
    }

    public State require(CurrentUser user, boolean lock) {
        State row = state(user.userId(), lock);
        if (row == null) {
            throw new BusinessException(ApiError.UNAUTHORIZED);
        }
        if (!"ACTIVE".equals(row.status())) {
            throw new BusinessException(ApiError.FORBIDDEN);
        }
        if (row.tokenVersion() != user.tokenVersion() || !row.role().equals(user.role().name())) {
            throw new BusinessException(ApiError.UNAUTHORIZED);
        }
        return row;
    }

    public Details details(State user) {
        if ("VOLUNTEER".equals(user.role())) {
            var fields = db.query("SELECT real_name,student_number FROM volunteer_profile WHERE user_id=?",
                    (rs, n) -> new String[]{rs.getString(1), rs.getString(2)}, user.id());
            String[] value = fields.isEmpty() ? new String[]{null, null} : fields.getFirst();
            return new Details(user.id(), user.role(), user.verificationStatus(), user.rejectionReason(),
                    user.revision(), value[0], value[1], null, null, null);
        }
        var fields = db.query("SELECT organization_name,leader_name,proof_id "
                + "FROM organization_profile WHERE user_id=?",
                (rs, n) -> new Details(user.id(), user.role(), user.verificationStatus(), user.rejectionReason(),
                        user.revision(), null, null, rs.getString(1), rs.getString(2),
                        rs.getObject(3, Long.class)), user.id());
        return fields.isEmpty() ? new Details(user.id(), user.role(), user.verificationStatus(),
                user.rejectionReason(), user.revision(), null, null, null, null, null)
                : fields.getFirst();
    }

    public void volunteer(long id, String name, String number) {
        if (db.update("UPDATE volunteer_profile SET real_name=?,student_number=? WHERE user_id=?",
                name, number, id) == 0) {
            db.update("INSERT INTO volunteer_profile(user_id,real_name,student_number) VALUES(?,?,?)",
                    id, name, number);
        }
    }

    public void organization(long id, String name, String leader, long proof) {
        if (db.update("UPDATE organization_profile SET organization_name=?,leader_name=?,proof_id=? WHERE user_id=?",
                name, leader, proof, id) == 0) {
            db.update("INSERT INTO organization_profile(user_id,organization_name,leader_name,proof_id) "
                    + "VALUES(?,?,?,?)",
                    id, name, leader, proof);
        }
    }

    public void pending(long id) {
        db.update("UPDATE user_account SET verification_status='PENDING',rejection_reason=NULL,"
                + "verification_revision=verification_revision+1 WHERE id=?", id);
    }

    public void decide(long id, String decision, String reason) {
        db.update("UPDATE user_account SET verification_status=?,rejection_reason=? WHERE id=?", decision, reason, id);
    }

    public List<State> page(String status, String role, long offset, int size) {
        return db.query("SELECT id FROM user_account WHERE role<>'ADMIN' AND verification_status=?"
                + (role == null ? "" : " AND role=?") + " ORDER BY id LIMIT ? OFFSET ?",
                (rs, n) -> state(rs.getLong(1), false),
                role == null ? new Object[]{status, size, offset} : new Object[]{status, role, size, offset});
    }

    public long count(String status, String role) {
        return db.queryForObject("SELECT COUNT(*) FROM user_account WHERE role<>'ADMIN' AND verification_status=?"
                + (role == null ? "" : " AND role=?"), Long.class,
                role == null ? new Object[]{status} : new Object[]{status, role});
    }

    public Asset asset(long id) {
        return db.query("SELECT id,owner_user_id,purpose,storage_key,mime_type FROM file_asset WHERE id=?",
                (rs, n) -> new Asset(rs.getLong(1), rs.getLong(2), rs.getString(3),
                        rs.getString(4), rs.getString(5)), id)
                .stream().findFirst().orElse(null);
    }

    public long asset(long owner, String keyValue, String mime) {
        var key = new GeneratedKeyHolder();
        db.update(connection -> {
            var statement = connection.prepareStatement(
                    "INSERT INTO file_asset(owner_user_id,purpose,storage_key,mime_type) VALUES(?,'PROOF',?,?)",
                    Statement.RETURN_GENERATED_KEYS);
            statement.setLong(1, owner);
            statement.setString(2, keyValue);
            statement.setString(3, mime);
            return statement;
        }, key);
        return java.util.Objects.requireNonNull(key.getKey()).longValue();
    }
}
