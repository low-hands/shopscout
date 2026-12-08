// 后端请求封装：token 管理 + Result 统一处理。
//
// 后端响应结构是 Result<T> = { code, message, data }：
//   code === 'OK' 表示成功；其他 code（SLOT_FULL / NOT_CURRENT_GRABBER 等）
//   是业务结果而不是服务器错误——前端按 code 分支处理，绝不解析文案。

import { createGrabRequestClient } from './grabRequests';
export type { GrabResult } from './grabRequests';

export interface ApiResult<T> {
  code: string;
  message: string;
  data: T;
}

let token: string | null = localStorage.getItem('dash_token');
let currentUserId: number | null = null;
try { currentUserId = token ? JSON.parse(localStorage.getItem('dash_user') || 'null') : null; } catch { /* 无效本地身份按未登录处理。 */ }

export function getToken() { return token; }
export function getUserId() { return currentUserId; }

export async function issueToken(userId: number): Promise<string> {
  const resp = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId }),
  });
  if (!resp.ok) throw new Error('登录服务暂时不可用，请确认服务已启动后重试');
  const body = (await resp.json()) as ApiResult<{ token: string; userId: number }>;
  if (body.code !== 'OK') throw new Error(body.message);
  return body.data.token;
}

export async function login(userId: number): Promise<string> {
  token = await issueToken(userId);
  currentUserId = userId;
  localStorage.setItem('dash_token', token!);
  localStorage.setItem('dash_user', JSON.stringify(userId));
  return token!;
}

/** 并发抢单演示后恢复原身份：token 与模块内 userId 一起恢复，
 *  只写 localStorage 不恢复模块变量的话 getUserId() 会返回错的值（实测踩过） */
export function restoreIdentity(tok: string | null, userId: number | null) {
  token = tok;
  currentUserId = userId;
  if (tok) localStorage.setItem('dash_token', tok);
  if (userId !== null) localStorage.setItem('dash_user', JSON.stringify(userId));
}

export function logout() {
  token = null;
  currentUserId = null;
  localStorage.removeItem('dash_token');
  localStorage.removeItem('dash_user');
  window.dispatchEvent(new Event('dash:logout'));
}

export class BizError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

/** 发请求并返回 data；code 非 OK 时抛 BizError（带业务码） */
async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const requestToken = token;
  const headers: Record<string, string> = {};
  if (requestToken) headers['Authorization'] = `Bearer ${requestToken}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const resp = await fetch(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (resp.status === 401) {
    // 已切换身份时，旧请求的 401 不能把新会话退出。
    if (token === requestToken) { logout(); location.hash = '#/'; }
    throw new BizError('UNAUTHORIZED', '会话已过期，请重新登录');
  }
  if (!resp.ok) throw new BizError('HTTP_ERROR', '服务暂时不可用，请稍后重试');
  // 后端所有 long 都序列化为 string；仅金额转安全整数，ID 保留原始字符串。
  const result = JSON.parse(await resp.text(), (key, value) => {
    if (['rewardCents', 'amountCents', 'availableCents', 'frozenCents'].includes(key)) {
      const amount = Number(value);
      if (!Number.isSafeInteger(amount)) throw new BizError('INVALID_AMOUNT', '金额数据超出可显示范围');
      return amount;
    }
    return value;
  }) as ApiResult<T>;
  if (result.code !== 'OK') throw new BizError(result.code, result.message);
  return result.data;
}

// ── 活动（活动单）──────────────────────────────────────────────
export interface ErrandCard {
  /** 后端以字符串返回：雪花 ID 超过 JS 安全整数（2^53），
   *  按 number 解析会截断精度，全程必须按 string 处理 */
  id: string;
  title: string;
  status: string;
  type: string;
  rewardCents: number;
  slotTotal: number;
  slotTaken: number;
  publisherId: string;
  grabberId: string;
  round: number;
  role: string;
  availableActions: string[];
  /** 仅详情接口返回：活动粉丝门槛（0 = 不限）与查看者自己的粉丝数 */
  minFollowers?: number;
  viewerFollowers?: number;
}

/** 粉丝数展示：1.2 万 / 800 */
export const fans = (n: number) => (n >= 10000 ? `${+(n / 10000).toFixed(1)} 万` : n.toLocaleString('zh-CN'));

export interface StatusChange {
  time: string; from: string; to: string; round: number; operatorId: string;
}

const grabRequests = createGrabRequestClient({
  identity: () => ({ userId: currentUserId, token }),
  unauthorized: () => { logout(); location.hash = '#/'; },
});

export const api = {
  creditSelf: () => request<{ score: number; windowDays: number; events: { type: string; description: string; delta: number; refId: string; time: string }[] }>('/api/credit/self'),
  creditRanking: (campusId = 1, limit = 20) => request<{ userId: string; score: number }[]>(`/api/credit/ranking?campusId=${campusId}&limit=${limit}`),
  health: () => request<{ status: string }>('/api/health'),
  list: (campusId = 1, status?: string) =>
    request<ErrandCard[]>(`/api/errands?campusId=${campusId}${status ? `&status=${status}` : ''}`),
  mine: (role: 'PUBLISHED_BY_ME' | 'GRABBED_BY_ME') =>
    request<ErrandCard[]>(`/api/errands/mine?role=${role}`),
  detail: (id: string) => request<ErrandCard>(`/api/errands/${id}`),
  timeline: (id: string) => request<StatusChange[]>(`/api/errands/${id}/timeline`),
  publish: (req: { title: string; rewardCents: number; slotTotal: 1; type?: string; minFollowers?: number }) =>
    request<{ errandId: string; status: string }>('/api/errands', 'POST', req),
  grab: async (id: string, expectedRound?: number) => {
    const operationUser = currentUserId;
    const operationToken = token;
    const original = grabRequests.pending(id);
    const round = original?.expectedRound ?? expectedRound ?? (await request<ErrandCard>(`/api/errands/${id}`)).round;
    if (currentUserId !== operationUser || token !== operationToken) {
      throw new BizError('IDENTITY_CHANGED', '登录身份已变化，请在当前身份下重新操作');
    }
    return grabRequests.grab(id, round);
  },
  pendingGrab: grabRequests.pending,
  recoverGrab: grabRequests.recover,
  action: (id: string, name: 'confirm' | 'pickup' | 'deliver' | 'settle' | 'cancel' | 'dispute', expectedRound?: number, arrivalCode?: string) => {
    if (name === 'confirm' && (!Number.isInteger(expectedRound) || expectedRound! < 0)) {
      return Promise.reject(new BizError('INVALID_ROUND', '确认轮次无效，请刷新活动后重试'));
    }
    // 确认使用点击时的轮次；不得自动读取新轮次并替用户确认新的占位。
    const body = name === 'confirm' ? { expectedRound } : name === 'pickup' ? { code: arrivalCode } : undefined;
    return request<unknown>(`/api/errands/${id}/${name}`, 'POST', body);
  },
  /** 商家查看到店核销码（仅发布商家、仅待到店阶段） */
  arrivalCode: (id: string) => request<{ code: string }>(`/api/errands/${id}/arrival-code`),
  arbitrate: (id: string, favor: 'RUNNER' | 'PUBLISHER') =>
    request<{ result: string }>(`/api/errands/${id}/arbitrate`, 'POST', { favor }),
  wallet: () => request<{ availableCents: number; frozenCents: number }>('/api/wallet'),
  ledger: () => request<{
    time: string; direction: string; amountCents: number;
    refType: string; refId: string; bizNo: string;
  }[]>('/api/wallet/ledger'),
  notifications: () => request<{
    id: string; errandId: string; type: string; content: string; time: string;
  }[]>('/api/notifications'),
  unread: async () => {
    const result = await request<{ count: number | string }>('/api/notifications/unread');
    return { count: Number(result.count) };
  },
};

/** 金额展示：分 -> 元 */
export function yuan(cents: number): string {
  return `¥${(cents / 100).toFixed(2)}`;
}

export const STATUS_TEXT: Record<string, string> = {
  DRAFT: '草稿', PUBLISHED: '招募中', LOCKED: '待确认档期', ACCEPTED: '待到店',
  PICKED_UP: '创作中', DELIVERED: '笔记待验收', SETTLED: '已结算',
  CLOSED: '已关闭', CANCELLED: '已取消', DISPUTED: '争议中', REFUNDED: '已退款',
};

export const ACTION_TEXT: Record<string, string> = {
  GRAB: '抢名额', CONFIRM: '确认档期', PICKUP: '到店打卡', DELIVER: '提交笔记',
  SETTLE: '验收通过（结算）', CANCEL: '取消并退款', DISPUTE: '发起争议',
  ARBITRATE: '仲裁',
};

export const TYPE_TEXT: Record<string, string> = { DELIVERY: '美食探店', BUY: '新品体验', QUEUE: '打卡拍摄', OTHER: '其他合作' };
export const TYPE_ICON: Record<string, string> = { DELIVERY: 'spark', BUY: 'bag', QUEUE: 'pin', OTHER: 'grid' };
