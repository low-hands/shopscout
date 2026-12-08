package com.campusdash.shared;

/**
 * 业务错误码。抢单是高失败率场景（N 抢 1 时绝大多数请求都会失败），
 * 所以"抢不到"不是异常而是正常返回码，只有真正的异常状况才抛异常。
 */
public enum ErrorCode {

    OK("成功"),
    REQUEST_PROCESSING("请求处理中，请使用原请求标识查询"),
    REQUEST_CONFLICT("请求标识已绑定其他参数"),
    REQUEST_EXPIRED("请求已过期"),
    REQUEST_NOT_FOUND("请求尚未登记"),
    INVALID_REQUEST("请求参数不合法"),
    DEPENDENCY_UNAVAILABLE("依赖暂不可用，请保留原请求标识重试"),

    // 抢单结果码
    SLOT_FULL("名额已满"),
    ALREADY_GRABBED("你已抢过该活动"),
    ERRAND_NOT_GRABBABLE("活动当前不可抢"),
    DUPLICATE_REQUEST("重复请求"),
    GRAB_CONFLICT("并发冲突，抢单失败"),
    GRAB_RATE_LIMITED("当前活动过热，请稍后再试"),

    // 资格
    CREDIT_TOO_LOW("信用分不足"),
    TOO_MANY_ONGOING("在途活动数已达上限"),
    FOLLOWERS_TOO_LOW("粉丝数未达到活动门槛"),
    INVALID_FOLLOWER_THRESHOLD("粉丝门槛需在 0 到 1000 万之间"),

    // 资金
    INSUFFICIENT_BALANCE("余额不足"),
    ESCROW_ALREADY_EXISTS("该活动已托管"),
    ESCROW_NOT_FOUND("托管单不存在"),
    ESCROW_NOT_HELD("托管单已结算或已退款"),
    ALREADY_SETTLED("活动已结算"),
    ALREADY_REFUNDED("活动已退款"),
    SETTLE_CONFLICT("并发冲突，结算失败"),
    REFUND_CONFLICT("并发冲突，退款失败"),

    // 确认与流转
    NOT_CURRENT_GRABBER("你不是当前抢中者"),
    ALREADY_CONFIRMED("活动已确认"),
    TRANSFER_SKIPPED("流转已失效（状态或轮次不匹配）"),
    NO_CANDIDATE("候选队列为空"),

    // 到店核销
    ARRIVAL_CODE_INVALID("核销码不正确"),
    ARRIVAL_CODE_LOCKED("核销码输错次数过多，请稍后再试"),
    ARRIVAL_CODE_NOT_ISSUED("商家尚未出示核销码"),
    ARRIVAL_CODE_NOT_AVAILABLE("当前阶段没有核销码"),
    ARRIVAL_SERVICE_UNAVAILABLE("核销服务暂不可用，请稍后重试"),

    // 状态与权限
    NOT_PUBLISHER("你不是该活动的发布商家"),
    NOT_ARBITRABLE("活动当前不可仲裁"),

    // 通用
    UNAUTHORIZED("未登录或会话已过期"),
    ERRAND_NOT_FOUND("活动不存在"),
    ACCOUNT_NOT_FOUND("账户不存在"),
    ILLEGAL_STATE_TRANSITION("非法状态流转"),
    STALE_VERSION("数据已被并发修改"),
    INTERNAL_ERROR("系统内部错误");

    private final String message;

    ErrorCode(String message) {
        this.message = message;
    }

    public String message() {
        return message;
    }
}
