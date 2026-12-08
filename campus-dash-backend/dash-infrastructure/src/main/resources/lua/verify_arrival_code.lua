-- 到店核销码校验 + 失败计数（防暴力猜码）。
--
-- 为什么必须用 Lua：如果先 GET 失败次数、再比对、再 INCR，
-- 100 个并发猜测会同时读到"失败 0 次"，限次形同虚设。脚本整体执行，没有这个窗口。
-- 6 位数字共 10^6 种组合，窗口内最多猜 maxFailures 次，暴力枚举不可行。
--
-- KEYS[1] = dash:arrival:{errandId}:code    核销码
-- KEYS[2] = dash:arrival:{errandId}:fails   窗口内失败次数（两个 key 同一 hash tag，集群下同槽）
-- ARGV[1] = 达人输入的码
-- ARGV[2] = 窗口内最大失败次数
-- ARGV[3] = 锁定窗口秒数（从第一次失败开始计）
-- 返回：1=匹配  0=不匹配  -1=商家尚未签发  -2=失败次数过多已锁定
local fails = tonumber(redis.call('GET', KEYS[2]) or '0')
if fails >= tonumber(ARGV[2]) then
    return -2
end

local code = redis.call('GET', KEYS[1])
if not code then
    return -1
end

if code == ARGV[1] then
    -- 不在这里删码：删码放到状态提交之后，避免"码已消费、状态没推进"后达人无法重试
    return 1
end

fails = redis.call('INCR', KEYS[2])
if fails == 1 then
    redis.call('EXPIRE', KEYS[2], tonumber(ARGV[3]))
end
return 0
