package cn.yixing.participation.activity;

import cn.yixing.participation.activity.ActivityStore.Application;
import cn.yixing.participation.activity.ActivityStore.Version;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ActivityExpiry {
    private final ActivityStore db;

    public ActivityExpiry(ActivityStore db) {
        this.db = db;
    }

    // Commit expiry before a later request can fail with 409. All writers use the same activity lock.
    @Transactional(isolation = Isolation.READ_COMMITTED, propagation = Propagation.REQUIRES_NEW)
    public void expire(long activityId) {
        if (db.event(activityId, true) == null) {
            return;
        }
        Application pending = db.pending(activityId);
        if (pending == null) {
            return;
        }
        Version candidate = db.version(pending.candidateVersionId());
        var now = db.now();
        if (!now.isBefore(pending.expiresAt()) || !now.isBefore(candidate.endTime())) {
            db.expire(pending.id());
        }
    }
}
