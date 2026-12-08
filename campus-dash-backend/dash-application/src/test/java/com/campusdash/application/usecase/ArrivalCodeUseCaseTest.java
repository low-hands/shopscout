package com.campusdash.application.usecase;

import com.campusdash.domain.errand.model.Errand;
import com.campusdash.domain.errand.model.ErrandStatus;
import com.campusdash.domain.errand.model.ErrandType;
import com.campusdash.domain.errand.ports.ArrivalCodePort;
import com.campusdash.domain.errand.ports.ErrandRepository;
import com.campusdash.shared.BizException;
import com.campusdash.shared.ErrorCode;
import com.campusdash.shared.Money;
import org.junit.jupiter.api.Test;

import java.lang.reflect.Proxy;
import java.time.Duration;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;

class ArrivalCodeUseCaseTest {

    static final long ERRAND = 99, PUBLISHER = 11, RUNNER = 22, STRANGER = 33;

    @Test void publisherGetsCodeOnlyWhileAwaitingArrival() {
        var f = new Fixture();
        assertEquals("123456", f.useCase.codeForPublisher(ERRAND, PUBLISHER));
        assertEquals(Duration.ofHours(48), f.port.issuedTtl);

        assertCode(ErrorCode.NOT_PUBLISHER, () -> f.useCase.codeForPublisher(ERRAND, RUNNER));
        f.current = f.errand(ErrandStatus.PICKED_UP);
        assertCode(ErrorCode.ARRIVAL_CODE_NOT_AVAILABLE, () -> f.useCase.codeForPublisher(ERRAND, PUBLISHER));
    }

    @Test void matchingCodeChecksInThenRevokes() {
        var f = new Fixture();
        f.port.result = ArrivalCodePort.VerifyResult.MATCHED;
        f.useCase.checkIn(ERRAND, RUNNER, "123456");
        assertEquals(1, f.pickUp.calls);
        assertEquals(1, f.port.revokes, "状态推进后才清理核销码");
    }

    @Test void wrongLockedOrUnissuedCodeNeverMovesTheState() {
        var f = new Fixture();
        f.port.result = ArrivalCodePort.VerifyResult.MISMATCH;
        assertCode(ErrorCode.ARRIVAL_CODE_INVALID, () -> f.useCase.checkIn(ERRAND, RUNNER, "000000"));
        f.port.result = ArrivalCodePort.VerifyResult.LOCKED;
        assertCode(ErrorCode.ARRIVAL_CODE_LOCKED, () -> f.useCase.checkIn(ERRAND, RUNNER, "000000"));
        f.port.result = ArrivalCodePort.VerifyResult.NOT_ISSUED;
        assertCode(ErrorCode.ARRIVAL_CODE_NOT_ISSUED, () -> f.useCase.checkIn(ERRAND, RUNNER, "000000"));
        assertEquals(0, f.pickUp.calls);
        assertEquals(0, f.port.revokes);
    }

    @Test void strangersAndMalformedInputDoNotConsumeTheFailureBudget() {
        var f = new Fixture();
        assertCode(ErrorCode.NOT_CURRENT_GRABBER, () -> f.useCase.checkIn(ERRAND, STRANGER, "123456"));
        assertCode(ErrorCode.ARRIVAL_CODE_INVALID, () -> f.useCase.checkIn(ERRAND, RUNNER, "12345"));
        assertCode(ErrorCode.ARRIVAL_CODE_INVALID, () -> f.useCase.checkIn(ERRAND, RUNNER, null));
        f.current = f.errand(ErrandStatus.LOCKED);
        assertCode(ErrorCode.ILLEGAL_STATE_TRANSITION, () -> f.useCase.checkIn(ERRAND, RUNNER, "123456"));
        assertEquals(0, f.port.verifies, "非当前达人、格式错误、阶段不对都不能碰失败计数");
    }

    @Test void redisFailureFailsClosed() {
        var f = new Fixture();
        f.port.broken = true;
        assertCode(ErrorCode.ARRIVAL_SERVICE_UNAVAILABLE, () -> f.useCase.checkIn(ERRAND, RUNNER, "123456"));
        assertCode(ErrorCode.ARRIVAL_SERVICE_UNAVAILABLE, () -> f.useCase.codeForPublisher(ERRAND, PUBLISHER));
        assertEquals(0, f.pickUp.calls);
    }

    @Test void revokeFailureAfterCommitIsTolerated() {
        var f = new Fixture();
        f.port.result = ArrivalCodePort.VerifyResult.MATCHED;
        f.port.revokeBroken = true;
        assertDoesNotThrow(() -> f.useCase.checkIn(ERRAND, RUNNER, "123456"));
        assertEquals(1, f.pickUp.calls);
    }

    private static void assertCode(ErrorCode expected, Runnable action) {
        BizException e = assertThrows(BizException.class, action::run);
        assertEquals(expected, e.code());
    }

    private static final class Fixture {
        Errand current = errand(ErrandStatus.ACCEPTED);
        final FakePort port = new FakePort();
        final RecordingPickUp pickUp = new RecordingPickUp();
        final ArrivalCodeUseCase useCase;

        Fixture() {
            ErrandRepository errands = (ErrandRepository) Proxy.newProxyInstance(
                    ErrandRepository.class.getClassLoader(), new Class<?>[]{ErrandRepository.class},
                    (proxy, method, args) -> {
                        if (method.getName().equals("findById")) return Optional.ofNullable(current);
                        throw new AssertionError(method.getName());
                    });
            useCase = new ArrivalCodeUseCase(errands, port, pickUp, () -> "123456",
                    Duration.ofHours(48), 5, Duration.ofMinutes(10));
        }

        Errand errand(ErrandStatus status) {
            return Errand.rehydrate(ERRAND, 1, PUBLISHER, ErrandType.DELIVERY, "街角咖啡探店",
                    Money.ofCents(1500), 1, RUNNER, status, 1, 0, 3, null);
        }
    }

    private static final class FakePort implements ArrivalCodePort {
        VerifyResult result = VerifyResult.MATCHED;
        boolean broken, revokeBroken;
        int verifies, revokes;
        Duration issuedTtl;

        @Override public String issueIfAbsent(long errandId, String candidate, Duration ttl) {
            if (broken) throw new IllegalStateException("redis down");
            issuedTtl = ttl;
            return candidate;
        }
        @Override public VerifyResult verify(long errandId, String code, int maxFailures, Duration lockWindow) {
            if (broken) throw new IllegalStateException("redis down");
            verifies++;
            return result;
        }
        @Override public void revoke(long errandId) {
            if (revokeBroken) throw new IllegalStateException("redis down");
            revokes++;
        }
    }

    private static final class RecordingPickUp extends PickUpErrandUseCase {
        int calls;
        RecordingPickUp() { super(null, null); }
        @Override public void pickUp(long errandId, long runnerId) { calls++; }
    }
}
