package com.campusdash.domain.errand.ports;

/**
 * 达人粉丝门槛：商家发布活动时设定最低粉丝数，抢名额时校验达人粉丝数。
 *
 * 单独成端口而不进 Errand 聚合：门槛是"报名资格"，和信用分、在途数一样属于准入规则，
 * 不参与状态机流转，也不需要跟着活动详情进缓存。
 */
public interface FollowerGatePort {

    /** 发布时写入门槛，与托管扣款、活动落库在同一事务 */
    void saveMinFollowers(long errandId, int minFollowers);

    /** 活动的最低粉丝数，未设置返回 0 */
    int minFollowersOf(long errandId);

    /** 达人粉丝数，无档案返回 0 */
    int followersOf(long userId);
}
