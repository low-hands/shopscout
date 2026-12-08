package com.campusdash.infrastructure.cache;

import com.campusdash.domain.errand.ports.ArrivalCodePort;
import org.springframework.core.io.ClassPathResource;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.List;

/** 到店核销码的 Redis 实现：两个 Lua 脚本保证 get-or-set 与"限次校验"的原子性。 */
@Component
public class RedisArrivalCodeAdapter implements ArrivalCodePort {

    private final StringRedisTemplate redis;
    private final DefaultRedisScript<String> issue = script("issue_arrival_code.lua", String.class);
    private final DefaultRedisScript<Long> verify = script("verify_arrival_code.lua", Long.class);

    public RedisArrivalCodeAdapter(StringRedisTemplate redis) {
        this.redis = redis;
    }

    private static <T> DefaultRedisScript<T> script(String name, Class<T> type) {
        DefaultRedisScript<T> script = new DefaultRedisScript<>();
        script.setLocation(new ClassPathResource("lua/" + name));
        script.setResultType(type);
        return script;
    }

    /** 花括号是 hash tag：同一活动的码与失败计数落在同一个集群槽，Lua 多 key 才合法 */
    public static String codeKey(long errandId) { return "dash:arrival:{" + errandId + "}:code"; }
    public static String failsKey(long errandId) { return "dash:arrival:{" + errandId + "}:fails"; }

    @Override
    public String issueIfAbsent(long errandId, String candidate, Duration ttl) {
        String code = redis.execute(issue, List.of(codeKey(errandId)), candidate, Long.toString(ttl.toSeconds()));
        if (code == null) throw new IllegalStateException("签发核销码无返回 errandId=" + errandId);
        return code;
    }

    @Override
    public VerifyResult verify(long errandId, String code, int maxFailures, Duration lockWindow) {
        Long result = redis.execute(verify, List.of(codeKey(errandId), failsKey(errandId)),
                code, Integer.toString(maxFailures), Long.toString(lockWindow.toSeconds()));
        if (result == null) throw new IllegalStateException("核销码校验无返回 errandId=" + errandId);
        return switch (result.intValue()) {
            case 1 -> VerifyResult.MATCHED;
            case 0 -> VerifyResult.MISMATCH;
            case -1 -> VerifyResult.NOT_ISSUED;
            case -2 -> VerifyResult.LOCKED;
            default -> throw new IllegalStateException("未知校验结果 " + result);
        };
    }

    @Override
    public void revoke(long errandId) {
        redis.delete(List.of(codeKey(errandId), failsKey(errandId)));
    }
}
