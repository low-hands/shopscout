export const IDENTITIES = [
  { userId: 1001, name: '街角咖啡', role: '入驻商家', desc: '发布探店活动，让好内容带来新客', icon: 'bag' },
  { userId: 2001, name: '泡', role: '探店达人', desc: '发现好店，用笔记记录每一次到访', icon: 'spark' },
  { userId: 2002, name: '达人 B', role: '探店达人', desc: '另一位达人身份，体验多人抢名额', icon: 'users' },
  { userId: 9001, name: '平台审核员', role: '审核员', desc: '处理笔记争议，裁定报酬归属', icon: 'shield' },
];

// 昵称仅用于展示；用字符串匹配，避免影响后端用户 ID 的精度与身份判断。
export function displayUserName(userId: string | number) {
  const id = String(userId);
  return IDENTITIES.find(identity => String(identity.userId) === id)?.name ?? `用户 #${id.slice(-6)}`;
}
