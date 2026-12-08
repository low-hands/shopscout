package com.campusdash.application.usecase;
import com.campusdash.domain.errand.model.*;
import com.campusdash.domain.errand.ports.ErrandCachePort;
import org.springframework.stereotype.Service;
import org.slf4j.LoggerFactory;
@Service
public class PublishErrandUseCase {
    private final PublishErrandStep step;
    private final GrabProjectionSync sync;
    private final ErrandCachePort cache;
    public PublishErrandUseCase(PublishErrandStep step, GrabProjectionSync sync, ErrandCachePort cache) {
        this.step=step; this.sync=sync; this.cache=cache;
    }
    /** minFollowers：达人粉丝门槛，0 表示不限 */
    public record Command(long campusId, long publisherId, ErrandType type, String title, long rewardCents, int slotTotal,
                          int minFollowers) {
        public Command(long campusId, long publisherId, ErrandType type, String title, long rewardCents, int slotTotal) {
            this(campusId, publisherId, type, title, rewardCents, slotTotal, 0);
        }
    }
    public record Result(long errandId, ErrandStatus status, long frozenCents) {}
    public Result publish(Command cmd) {
        Result result=step.publish(cmd);
        sync.bestEffort(result.errandId());
        try { cache.registerExisting(result.errandId()); }
        catch (RuntimeException ex) { LoggerFactory.getLogger(getClass()).warn("发布已提交，缓存登记失败 errandId={}", result.errandId(), ex); }
        return result;
    }
}
