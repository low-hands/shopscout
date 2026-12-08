import { useCallback, useEffect, useRef, useState } from 'react';
import { api, fans, yuan, STATUS_TEXT, TYPE_TEXT, TYPE_ICON } from '../api';
import type { ErrandCard, StatusChange } from '../api';
import ActionButtons from '../components/ActionButtons';
import Icon from '../components/Icon';
import { subscribeWs } from '../ws';
import { displayUserName } from '../identities';
import './taskPages.css';

interface Props { errandId: string }

const TERMINAL = new Set(['SETTLED', 'CLOSED', 'CANCELLED', 'REFUNDED']);
const ROLE_TEXT: Record<string, string> = { PUBLISHER: '发布商家', CURRENT_RUNNER: '当前达人', VIEWER: '浏览活动', ARBITRATOR: '审核员' };
const STATUS_DESCRIPTION: Record<string, string> = {
  DRAFT: '活动尚未发布。', PUBLISHED: '活动正在招募，等待达人抢名额。',
  LOCKED: '已有达人抢到名额，正在等待确认到店档期；超时未确认将递补给候补达人。', ACCEPTED: '达人已确认档期，接下来将到店打卡。',
  PICKED_UP: '达人已到店，正在体验与创作笔记。', DELIVERED: '达人已提交笔记，请商家验收；超时未验收将自动结算。',
  SETTLED: '笔记已验收，报酬已结算给探店达人。', CANCELLED: '活动已取消，可前往钱包查看资金记录。',
  CLOSED: '活动流程已结束，可在下方回顾处理记录。', DISPUTED: '笔记存在争议，请等待平台审核结果。', REFUNDED: '活动已退款，可前往钱包查看资金记录。',
};

function formatTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
}

function operatorName(id: string, card: ErrandCard) {
  if (id === '-1') return '平台自动处理';
  if (id === card.publisherId) return `${displayUserName(id)} · 商家`;
  if (id === card.grabberId) return `${displayUserName(id)} · 达人`;
  return displayUserName(id);
}

export default function Detail({ errandId }: Props) {
  const [card, setCard] = useState<ErrandCard | null>(null);
  const [timeline, setTimeline] = useState<StatusChange[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [timelineError, setTimelineError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [arbitrating, setArbitrating] = useState(false);
  const [arbitrationBusy, setArbitrationBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const requestVersion = useRef(0);
  const arbitrationPending = useRef(false);
  const [arrivalCode, setArrivalCode] = useState<string | null>(null);
  const [arrivalCodeError, setArrivalCodeError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const version = ++requestVersion.current;
    setRefreshing(true);
    const [detailResult, timelineResult] = await Promise.allSettled([api.detail(errandId), api.timeline(errandId)]);
    if (version !== requestVersion.current) return;
    if (detailResult.status === 'fulfilled') {
      setCard(detailResult.value);
      setError(null);
      setUpdatedAt(new Date());
    } else setError(detailResult.reason instanceof Error ? detailResult.reason.message : '活动暂时无法加载，请重试。');
    if (timelineResult.status === 'fulfilled') {
      setTimeline([...timelineResult.value].sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime()));
      setTimelineError(false);
    } else setTimelineError(true);
    setLoading(false);
    setRefreshing(false);
  }, [errandId]);

  useEffect(() => {
    setCard(null);
    setTimeline([]);
    setLoading(true);
    setNotice(null);
    setArbitrating(false);
    void load();
    const unsubscribe = subscribeWs((event) => {
      if (event.type === 'errand.status' && String(event.payload.errandId) === errandId) void load();
    });
    return () => { unsubscribe(); requestVersion.current += 1; };
  }, [load, errandId]);

  useEffect(() => {
    if (!card || TERMINAL.has(card.status)) return;
    const timer = window.setInterval(() => { void load(); }, 10000);
    return () => window.clearInterval(timer);
  }, [load, card?.status]);

  // 商家在"待到店"阶段看到核销码；首次查看时由后端签发，之后返回同一个码
  const showArrivalCode = card?.role === 'PUBLISHER' && card?.status === 'ACCEPTED';
  useEffect(() => {
    setArrivalCode(null); setArrivalCodeError(null);
    if (!showArrivalCode) return;
    let active = true;
    api.arrivalCode(errandId)
      .then(r => { if (active) setArrivalCode(r.code); })
      .catch(e => { if (active) setArrivalCodeError(e instanceof Error ? e.message : '核销码暂时无法获取'); });
    return () => { active = false; };
  }, [errandId, showArrivalCode]);

  const arbitrate = async (favor: 'RUNNER' | 'PUBLISHER') => {
    if (arbitrationPending.current) return;
    arbitrationPending.current = true;
    setArbitrationBusy(true);
    setNotice(null);
    setError(null);
    try {
      const result = await api.arbitrate(errandId, favor);
      const messages: Record<string, string> = {
        SETTLED_TO_RUNNER: '审核已完成：支持达人，报酬已结算。',
        REFUNDED_TO_PUBLISHER: '审核已完成：支持商家，报酬已退回。',
        ALREADY_DONE: '该争议已处理，请查看最新活动状态。',
        CONFLICT: '活动状态已发生变化，请查看最新记录后重试。',
      };
      setNotice(messages[result.result] || '处理结果已更新，请查看活动最新状态。');
      setArbitrating(false);
      window.dispatchEvent(new Event('dash:changed'));
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : '审核结果提交失败，请重试。'); }
    finally { arbitrationPending.current = false; setArbitrationBusy(false); }
  };

  if (!card) return <div className="task-detail-page"><a className="task-back-link" href="#/square"><Icon name="arrow-left" size={16} /> 返回活动广场</a><section className="panel empty-state task-detail-empty"><Icon name={loading ? 'clock' : 'package'} size={32} /><h2>{loading ? '正在打开这个活动' : '暂时无法打开活动'}</h2><p>{loading ? '活动信息与最新进展即将呈现。' : error || '请稍后再试。'}</p>{!loading && <button className="btn btn-primary" onClick={() => void load()} disabled={refreshing}>{refreshing ? '正在重试…' : '重新加载'}</button>}</section></div>;

  const hasRunner = Boolean(card.grabberId && card.grabberId !== '-1');
  const ordinaryActions = card.availableActions.filter((action) => action !== 'ARBITRATE');
  const canArbitrate = card.availableActions.includes('ARBITRATE');
  const fundState = card.status === 'SETTLED' ? '已结算' : card.status === 'REFUNDED' || card.status === 'CANCELLED' ? '查看退款记录' : card.status === 'CLOSED' || card.status === 'DRAFT' ? '查看资金记录' : '平台托管中';

  return (
    <div className="task-detail-page">
      <div className="task-detail-toolbar"><a className="task-back-link" href="#/square"><Icon name="arrow-left" size={16} /> 返回活动广场</a><div><span className="task-updated-at">{updatedAt ? `${updatedAt.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })} 更新` : ''}</span><button className="btn btn-ghost" onClick={() => void load()} disabled={refreshing}><Icon name="refresh" size={15} /> {refreshing ? '更新中…' : '刷新进度'}</button></div></div>
      <div className="page-head task-detail-head"><div><span className="eyebrow">CAMPAIGN DETAILS</span><h1>每一次探店，都有迹可循</h1><p>活动信息、到店进度与报酬状态，在这里一目了然。</p></div></div>
      {error && <div className="banner warn" role="alert">{error}<button className="task-inline-button" disabled={refreshing} onClick={() => void load()}>重试</button></div>}
      {notice && <div className="banner info" role="status">{notice}</div>}
      <div className="task-detail-layout">
        <div className="task-detail-main">
          <section className="panel task-overview">
            <div className="task-overview-top"><span className="task-detail-category"><Icon name={TYPE_ICON[card.type] || 'package'} size={18} /> {TYPE_TEXT[card.type] || '探店活动'}</span><span className={`status status-${card.status}`}>{STATUS_TEXT[card.status] || card.status}</span></div>
            <h2>{card.title}</h2><span className="task-order-id">活动编号 {card.id}</span>
            <div className="task-status-note"><span className="task-status-indicator" /><p>{STATUS_DESCRIPTION[card.status] || '可查看下方进度记录，了解活动的最新变化。'}</p></div>
            <dl className="task-facts"><div><dt>发布商家</dt><dd><Icon name="user" size={15} /><span title={`用户 ID：${card.publisherId}`}>{displayUserName(card.publisherId)}</span></dd></div><div><dt>探店达人</dt><dd><Icon name="user" size={15} /><span title={hasRunner ? `用户 ID：${card.grabberId}` : undefined}>{hasRunner ? displayUserName(card.grabberId!) : '招募中'}</span></dd></div><div><dt>招募名额</dt><dd>{card.slotTaken} / {card.slotTotal} 人</dd></div><div><dt>粉丝门槛</dt><dd>{card.minFollowers ? `≥ ${fans(card.minFollowers)}` : '不限'}{card.minFollowers && card.role !== 'PUBLISHER' && card.viewerFollowers !== undefined ? <span className={card.viewerFollowers >= card.minFollowers ? 'follower-ok' : 'follower-short'}>（你 {fans(card.viewerFollowers)}）</span> : null}</dd></div><div><dt>当前身份</dt><dd>{ROLE_TEXT[card.role] || '活动参与者'}</dd></div></dl>
          </section>
          <section className="panel task-progress"><div className="task-panel-title"><div><span className="task-section-icon"><Icon name="clock" size={18} /></span><h2>探店进展</h2></div><span>{timeline.length} 条记录</span></div>{timelineError && <div className="banner warn" role="status">进度记录暂未更新。<button className="task-inline-button" disabled={refreshing} onClick={() => void load()}>重新加载</button></div>}
            {timeline.length === 0 ? <div className="task-timeline-empty"><Icon name="clock" size={24} /><p>{timelineError ? '暂时无法读取进展记录' : '还没有进展记录'}</p><span>活动状态变化后，记录会显示在这里。</span></div> : <ol className="task-timeline">{timeline.map((item, index) => <li key={`${item.time}-${item.to}-${index}`} className={index === timeline.length - 1 ? 'is-latest' : ''}><div className="task-timeline-node">{index === timeline.length - 1 ? <span /> : <Icon name="check" size={11} />}</div><div className="task-timeline-content"><div className="task-timeline-title"><strong>{STATUS_TEXT[item.to] || item.to}</strong>{index === timeline.length - 1 && <span>最新进展</span>}<time dateTime={item.time}>{formatTime(item.time)}</time></div><p>{STATUS_TEXT[item.from] || item.from} <Icon name="arrow-right" size={12} /> {STATUS_TEXT[item.to] || item.to}</p><div className="task-timeline-meta"><span>{operatorName(item.operatorId, card)}</span>{item.round > 0 && <span>第 {item.round + 1} 轮招募</span>}</div></div></li>)}</ol>}
          </section>
        </div>
        <aside className="task-detail-aside">
          <section className="panel task-fund-card"><div className="task-panel-title"><div><Icon name="wallet" size={18} /><h2>探店报酬</h2></div></div><div className="task-fund-value">{yuan(card.rewardCents)}</div><span className="task-fund-state"><Icon name="shield" size={14} />{fundState}</span><div className="task-fund-breakdown"><div><span>报酬金额</span><strong>{yuan(card.rewardCents)}</strong></div><div><span>招募轮次</span><strong>第 {card.round + 1} 轮</strong></div></div><p>商家验收笔记后结算给达人，超时未验收自动结算。如有争议，可在支持的阶段发起处理。</p><a href="#/wallet">查看我的钱包 <Icon name="arrow-right" size={14} /></a></section>
          {showArrivalCode && <section className="panel arrival-code-card"><div className="task-panel-title"><div><Icon name="pin" size={18} /><h2>到店核销码</h2></div></div><div className="arrival-code-value" aria-label="到店核销码">{arrivalCode ?? (arrivalCodeError ? '——' : '······')}</div>{arrivalCodeError ? <p role="alert">{arrivalCodeError}</p> : <p>达人到店后，请当面出示此码，由达人输入完成到店打卡。请勿提前发送给达人。</p>}</section>}
          <section className="panel task-action-card"><div className="task-panel-title"><div><Icon name="check" size={18} /><h2>下一步</h2></div></div><p>{canArbitrate ? '核实笔记与到店情况后，裁定本次报酬的归属。' : ordinaryActions.length ? '请根据实际进展，更新探店进度。' : TERMINAL.has(card.status) ? '这个活动已结束，感谢每一次真实的分享。' : '当前无需你操作，新的进展会在这里更新。'}</p><ActionButtons card={{ ...card, availableActions: ordinaryActions }} onChanged={() => void load()} />
            {canArbitrate && <div className="task-arbitration">{!arbitrating ? <button className="btn btn-primary" onClick={() => setArbitrating(true)}>处理争议 <Icon name="arrow-right" size={16} /></button> : <div className="task-arbitration-choices"><div className="task-arbitration-note"><Icon name="shield" size={17} /><span>选择后将分配全部报酬 {yuan(card.rewardCents)}，请确认已核实情况。</span></div><button className="btn btn-primary" disabled={arbitrationBusy} onClick={() => void arbitrate('RUNNER')}>支持达人 · 结算报酬</button><button className="btn btn-ghost" disabled={arbitrationBusy} onClick={() => void arbitrate('PUBLISHER')}>支持商家 · 全额退款</button><button className="task-inline-button" disabled={arbitrationBusy} onClick={() => setArbitrating(false)}>{arbitrationBusy ? '正在提交处理结果…' : '暂不处理'}</button></div>}</div>}
          </section>
          <div className="task-trust-note"><Icon name="shield" size={19} /><p><strong>安心托管，进度可查</strong><span>到店、提交与验收记录会完整保留在进展中。</span></p></div>
        </aside>
      </div>
    </div>
  );
}
