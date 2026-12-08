-- 到店核销码：get-or-set。
-- 商家每次打开详情都会请求核销码，并发打开时只能有一个码生效，
-- 所以"读不到就写"必须在一个脚本里完成，不能 GET 后再 SET。
--
-- KEYS[1] = dash:arrival:{errandId}:code
-- ARGV[1] = 候选码（应用层用 SecureRandom 生成）
-- ARGV[2] = 有效期秒数
-- 返回：最终生效的核销码
local current = redis.call('GET', KEYS[1])
if current then
    return current
end
redis.call('SET', KEYS[1], ARGV[1], 'EX', tonumber(ARGV[2]))
return ARGV[1]
