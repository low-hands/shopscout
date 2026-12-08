package com.campusdash.application.usecase;

import com.campusdash.domain.errand.model.Errand;
import com.campusdash.domain.errand.model.ErrandStatus;
import com.campusdash.domain.errand.ports.ArrivalCodePort;
import com.campusdash.domain.errand.ports.ArrivalCodePort.VerifyResult;
import com.campusdash.domain.errand.ports.ErrandRepository;
import com.campusdash.shared.BizException;
import com.campusdash.shared.ErrorCode;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.security.SecureRandom;
import java.time.Duration;
import java.util.function.Supplier;
import java.util.regex.Pattern;

/**
 * 到店核销：商家出示 6 位核销码，达人到店后输入，校验通过才能 ACCEPTED -> PICKED_UP（到店打卡）。
 *
 * 职责划分：
 *   - 一次性：靠状态机 CAS 保证，同一活动单只能从 ACCEPTED 推进一次；
 *   - 防猜码：Redis Lua 原子"限次校验"，窗口内输错 maxFailures 次即锁定；
 *   - 防误伤：先校验调用者是当前达人且状态为 ACCEPTED，再碰失败计数，
 *     否则任何人都能故意输错把真正的达人锁在门外。
 */
@Service
public class ArrivalCodeUseCase {

    private static final Logger log = LoggerFactory.getLogger(ArrivalCodeUseCase.class);
    private static final Pattern FORMAT = Pattern.compile("\\d{6}");

    private final ErrandRepository errands;
    private final ArrivalCodePort codes;
    private final PickUpErrandUseCase pickUp;
    private final Supplier<String> generator;
    private final Duration codeTtl;
    private final int maxFailures;
    private final Duration lockWindow;

    @Autowired
    public ArrivalCodeUseCase(ErrandRepository errands, ArrivalCodePort codes, PickUpErrandUseCase pickUp,
                              @Value("${dash.arrival.code-ttl-seconds:172800}") long codeTtlSeconds,
                              @Value("${dash.arrival.max-failures:5}") int maxFailures,
                              @Value("${dash.arrival.lock-seconds:600}") long lockSeconds) {
        this(errands, codes, pickUp, secureSixDigits(), Duration.ofSeconds(codeTtlSeconds),
                maxFailures, Duration.ofSeconds(lockSeconds));
    }

    ArrivalCodeUseCase(ErrandRepository errands, ArrivalCodePort codes, PickUpErrandUseCase pickUp,
                       Supplier<String> generator, Duration codeTtl, int maxFailures, Duration lockWindow) {
        this.errands = errands;
        this.codes = codes;
        this.pickUp = pickUp;
        this.generator = generator;
        this.codeTtl = codeTtl;
        this.maxFailures = maxFailures;
        this.lockWindow = lockWindow;
    }

    private static Supplier<String> secureSixDigits() {
        SecureRandom random = new SecureRandom();
        return () -> String.format("%06d", random.nextInt(1_000_000));
    }

    /** 商家查看核销码：只有发布商家、只有"待到店"阶段可见；首次查看时签发 */
    public String codeForPublisher(long errandId, long actor) {
        Errand errand = load(errandId);
        if (errand.publisherId() != actor) {
            throw new BizException(ErrorCode.NOT_PUBLISHER, "errandId=" + errandId + " actor=" + actor);
        }
        if (errand.status() != ErrandStatus.ACCEPTED) {
            throw new BizException(ErrorCode.ARRIVAL_CODE_NOT_AVAILABLE, "status=" + errand.status());
        }
        try {
            return codes.issueIfAbsent(errandId, generator.get(), codeTtl);
        } catch (RuntimeException e) {
            throw new BizException(ErrorCode.ARRIVAL_SERVICE_UNAVAILABLE, "签发失败 errandId=" + errandId);
        }
    }

    /** 达人到店打卡：校验核销码后推进到 PICKED_UP */
    public void checkIn(long errandId, long runnerId, String code) {
        Errand errand = load(errandId);
        if (!Long.valueOf(runnerId).equals(errand.grabberId())) {
            throw new BizException(ErrorCode.NOT_CURRENT_GRABBER, "errandId=" + errandId + " actor=" + runnerId);
        }
        if (errand.status() != ErrandStatus.ACCEPTED) {
            throw new BizException(ErrorCode.ILLEGAL_STATE_TRANSITION, errand.status() + " -> " + ErrandStatus.PICKED_UP);
        }
        // 格式不对直接拒绝且不计入失败次数：手滑多输一位不该消耗猜码额度
        if (code == null || !FORMAT.matcher(code).matches()) {
            throw new BizException(ErrorCode.ARRIVAL_CODE_INVALID, "格式错误 errandId=" + errandId);
        }

        VerifyResult result;
        try {
            result = codes.verify(errandId, code, maxFailures, lockWindow);
        } catch (RuntimeException e) {
            // 失败关闭：核销服务不可用时宁可让达人稍后重试，也不放行未经校验的到店
            throw new BizException(ErrorCode.ARRIVAL_SERVICE_UNAVAILABLE, "校验失败 errandId=" + errandId);
        }
        switch (result) {
            case MISMATCH -> throw new BizException(ErrorCode.ARRIVAL_CODE_INVALID, "errandId=" + errandId);
            case LOCKED -> throw new BizException(ErrorCode.ARRIVAL_CODE_LOCKED, "errandId=" + errandId);
            case NOT_ISSUED -> throw new BizException(ErrorCode.ARRIVAL_CODE_NOT_ISSUED, "errandId=" + errandId);
            case MATCHED -> { }
        }

        // 并发两次正确输入时，状态机 CAS 只放行一次，另一次得到 STALE_VERSION
        pickUp.pickUp(errandId, runnerId);

        try {
            codes.revoke(errandId);
        } catch (RuntimeException e) {
            // 状态已离开 ACCEPTED，旧码已无法再用于打卡；残留由 TTL 回收
            log.warn("到店已提交，核销码清理失败 errandId={}", errandId, e);
        }
    }

    private Errand load(long errandId) {
        return errands.findById(errandId)
                .orElseThrow(() -> new BizException(ErrorCode.ERRAND_NOT_FOUND, "id=" + errandId));
    }
}
