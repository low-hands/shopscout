package com.campusdash.domain.errand.ports;

import java.time.Duration;

/**
 * 到店核销码存储端口。
 *
 * 核销码只用来证明"达人确实到了店"：商家在店内出示，达人现场输入。
 * 一次性语义由状态机保证（ACCEPTED -> PICKED_UP 的 CAS 只能成功一次），
 * 这里只负责签发、校验与防暴力猜测，因此存储可以放在 Redis 而不进数据库。
 */
public interface ArrivalCodePort {

    /** 已有未过期的码就原样返回，否则保存 candidate 并返回它（原子 get-or-set） */
    String issueIfAbsent(long errandId, String candidate, Duration ttl);

    /**
     * 原子校验：先看失败次数是否已达上限，再比对；比对失败则累加失败次数。
     * 校验成功不删除码——删除放在状态提交之后，避免"码已消费、状态没推进"。
     */
    VerifyResult verify(long errandId, String code, int maxFailures, Duration lockWindow);

    /** 状态推进后清理码与失败计数；尽力而为，失败只依赖 TTL 回收 */
    void revoke(long errandId);

    enum VerifyResult { MATCHED, MISMATCH, NOT_ISSUED, LOCKED }
}
