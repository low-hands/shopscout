import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, issueToken, TYPE_TEXT, TYPE_ICON, yuan } from '../api';
import type { ErrandCard } from '../api';
import { subscribeWs } from '../ws';
import ErrandCardView from '../components/ErrandCard';
import Icon from '../components/Icon';
import ShopArt from '../components/ShopArt';
import './mobileSquare.css';
interface GrabRow { label: string; ok: boolean; code: string; ms: number }
const STARTERS = [
  { type: 'DELIVERY', icon: 'spark', title: '新店开业招探店', text: '招募美食达人到店体验', template: '新店开业探店：到店品尝招牌套餐并发布图文笔记' },
  { type: 'BUY', icon: 'bag', title: '新品体验官', text: '真实试吃，写下体验', template: '秋季限定新品体验：到店试吃并发布体验笔记' },
  { type: 'QUEUE', icon: 'pin', title: '门店打卡拍摄', text: '环境、出片、氛围感', template: '门店打卡拍摄：拍摄 9 张环境图并发布打卡笔记' },
];
export default function Square() {
  const [cards, setCards] = useState<ErrandCard[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('ALL');
  const [sort, setSort] = useState('default');
  const [labOpen, setLabOpen] = useState(false);
  const [platformOpen, setPlatformOpen] = useState(false);
  const [target, setTarget] = useState('');
  const [count, setCount] = useState(6);
  const [grabbing, setGrabbing] = useState(false);
  const grabLock = useRef(false);
  const [grabLog, setGrabLog] = useState<GrabRow[]>([]);
  const [grabMessage, setGrabMessage] = useState('');
  const requestId = useRef(0);
  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true); setError('');
    try { const result = await api.list(1); if (id === requestId.current) { setCards(result); setUpdatedAt(new Date()); } }
    catch (e) { if (id === requestId.current) setError(e instanceof Error ? e.message : '活动加载失败'); }
    finally { if (id === requestId.current) setLoading(false); }
  }, []);
  useEffect(() => {
    void load();
    const unsub = subscribeWs(event => { if (event.type === 'errand.status') void load(); });
    const timer = window.setInterval(() => { if (!document.hidden) void load(); }, 30000);
    return () => { requestId.current++; unsub(); clearInterval(timer); };
  }, [load]);
  const filtered = useMemo(() => {
    const result = cards.filter(c => (category === 'ALL' || c.type === category) && `${c.title} ${c.id}`.toLowerCase().includes(query.trim().toLowerCase()));
    if (sort === 'reward') result.sort((a, b) => b.rewardCents - a.rewardCents);
    return result;
  }, [cards, category, query, sort]);
  const available = cards.filter(c => c.status === 'PUBLISHED');
  const totalReward = cards.reduce((sum, c) => sum + c.rewardCents, 0);
  const eligible = available.filter(c => c.slotTotal === 1 && c.slotTaken === 0);
  const spikeGrab = async () => {
    if (!target || grabLock.current) return;
    grabLock.current = true; setGrabbing(true); setGrabLog([]); setGrabMessage('');
    try {
      // 获取临时身份令牌不触碰当前登录会话，避免并发请求串号。
      const [tokens, latest] = await Promise.all([
        Promise.all(Array.from({ length: count }, (_, i) => issueToken(30000 + i))),
        api.detail(target),
      ]);
      const results = await Promise.all(tokens.map(async (tok, i) => {
        const start = performance.now();
        try {
          const resp = await fetch(`/api/errands/${target}/grab`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json', 'X-Request-Id': crypto.randomUUID() },
            body: JSON.stringify({ expectedRound: latest.round }),
          });
          const body = await resp.json();
          return { label: `达人 ${30000 + i}`, ok: resp.ok && body.data?.status === 'SUCCEEDED' && body.data?.grabbed === true,
            code: body.data?.code || body.code, ms: Math.round(performance.now() - start) };
        } catch { return { label: `达人 ${30000 + i}`, ok: false, code: 'NETWORK', ms: Math.round(performance.now() - start) }; }
      }));
      setGrabLog(results.sort((a, b) => Number(b.ok) - Number(a.ok)));
      setGrabMessage(`${count} 个请求已结束，${results.filter(r => r.ok).length} 人抢到名额。`);
      void load();
    } catch (e) { setGrabMessage(e instanceof Error ? e.message : '演示执行失败，请重试'); }
    finally { setGrabbing(false); grabLock.current = false; }
  };
  return <div className="square-page">
    <div className="page-head"><div><span className="eyebrow">DISCOVER LOCAL, SHARE REAL</span><h1>活动广场<span className="heading-dot">.</span></h1><p>发现附近正在招募的探店活动，用真实体验换一份报酬。</p></div><button className="btn btn-ghost" onClick={() => void load()} disabled={loading}><Icon name="refresh" size={15} className={loading ? 'is-spinning' : ''}/>刷新活动</button></div>
    <section className="square-hero"><div className="hero-copy"><span className="soft-label"><Icon name="spark" size={13}/>好店找达人，达人找好店</span><h2>一次到店，<br/><em>一篇好笔记。</em></h2><p>新店开业、新品上市、门店焕新。<br/>让真实的体验替好店说话。</p><div className="hero-mobile-copy"><strong>好店招募探店达人</strong><span>美食探店 · 新品体验 · 打卡拍摄</span></div><a href="#/publish" className="btn btn-primary"><span className="hero-desktop-cta">发布探店活动</span><span className="hero-mobile-cta">发活动</span><Icon name="arrow-right" size={15}/></a></div><ShopArt/><span className="hero-caption">EVERY VISIT TELLS A STORY</span></section>
    <div className="service-shortcuts">{STARTERS.map(s => <a key={s.type} href={`#/publish?type=${s.type}&template=${encodeURIComponent(s.template)}`}><span className={`shortcut-icon type-${s.type}`}><Icon name={s.icon} size={20}/></span><span><strong>{s.title}</strong><small>{s.text}</small></span><Icon name="arrow-right" size={16}/></a>)}</div>
    <div className="square-workspace"><section className="task-market" aria-label="活动列表">
      <div className="section-title"><h2>正在招募 <span>{loading && !updatedAt ? '—' : cards.length}</span></h2><span className="update-time">{updatedAt ? `${updatedAt.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })} 更新` : '等待加载'}</span></div>
      <div className="market-toolbar"><div className="category-tabs" aria-label="活动分类">{[['ALL', '全部活动'], ...Object.entries(TYPE_TEXT)].map(([key, label]) => <button key={key} className={category === key ? 'active' : ''} aria-pressed={category === key} onClick={() => setCategory(key)}>{label}</button>)}</div><div className="market-search-row"><label className="search-field"><Icon name="search" size={16}/><input aria-label="搜索活动" placeholder="搜索活动名称或编号" value={query} onChange={e => setQuery(e.target.value)}/>{query && <button aria-label="清除搜索" onClick={() => setQuery('')}><Icon name="close" size={14}/></button>}</label><select aria-label="活动排序" value={sort} onChange={e => setSort(e.target.value)}><option value="default">默认排序</option><option value="reward">报酬从高到低</option></select><button className="mobile-market-refresh" aria-label="刷新活动" onClick={() => void load()} disabled={loading}><Icon name="refresh" size={17} className={loading ? 'is-spinning' : ''}/></button></div></div>
      {error && <div className="banner warn" role="alert"><Icon name="info" size={17}/><span>{error}{updatedAt && '。下方保留上次加载的活动。'}</span><button className="text-button" onClick={() => void load()}>重试</button></div>}
      {loading && !updatedAt ? <div className="card-grid" aria-label="正在加载活动">{[0, 1, 2, 3].map(n => <div key={n} className="skeleton-card"><i/><i/><i/><i/></div>)}</div> : filtered.length > 0 ? <div className="card-grid">{filtered.map(c => <ErrandCardView key={c.id} card={c} onChanged={() => void load()}/>)}</div> : !error && <div className="empty-state"><span className="empty-icon"><Icon name={query || category !== 'ALL' ? 'search' : 'package'} size={30}/></span><h3>{query || category !== 'ALL' ? '没有找到匹配的活动' : '新的探店活动，正在路上'}</h3><p>{query || category !== 'ALL' ? '换个关键词，或者看看其他类型的活动。' : '暂时还没有正在招募的活动，商家可以发布第一个探店活动。'}</p>{query || category !== 'ALL' ? <button className="btn" onClick={() => { setQuery(''); setCategory('ALL'); }}>清除筛选</button> : <a className="btn btn-primary" href="#/publish"><Icon name="plus" size={16}/>发布活动</a>}</div>}
      {updatedAt && cards.length > 0 && <p className="list-footnote">{query || category !== 'ALL' ? `匹配 ${filtered.length} 条 · ` : ''}展示当前加载的 {cards.length} 个活动 · 名额与操作以最新状态为准</p>}
    </section><button className="mobile-platform-toggle" aria-expanded={platformOpen} aria-controls="square-platform-info" onClick={() => { if (platformOpen) setLabOpen(false); setPlatformOpen(!platformOpen); }}><Icon name="shield" size={16}/><span>了解平台</span><small>托管规则 · 广场统计 · 抢单演示</small><Icon name={platformOpen ? 'close' : 'plus'} size={16}/></button><aside id="square-platform-info" className={`market-aside${platformOpen ? ' is-open' : ''}`}>
      <section className="overview-panel"><div className="section-title"><h3>广场一览</h3><Icon name="grid" size={16}/></div><p>当前已加载活动</p><div className="overview-numbers"><div><strong>{updatedAt ? available.length : '—'}</strong><span>招募中</span></div><div><strong>{updatedAt ? yuan(totalReward) : '—'}</strong><span>报酬合计</span></div></div><div className="overview-types">{Object.entries(TYPE_TEXT).map(([type, label]) => <div key={type}><span><Icon name={TYPE_ICON[type]} size={14}/>{label}</span><strong>{updatedAt ? cards.filter(c => c.type === type).length : '—'}</strong></div>)}</div></section>
      <section className="how-it-works"><span className="soft-label"><Icon name="shield" size={14}/>安心合作</span><h3>每一次探店，<br/>都有清晰的下一步。</h3><ol><li><span>01</span><div><strong>发布与托管</strong><p>说清探店要求，报酬由平台托管。</p></div></li><li><span>02</span><div><strong>到店与创作</strong><p>确认档期、到店打卡、提交笔记。</p></div></li><li><span>03</span><div><strong>验收与结算</strong><p>笔记验收通过，报酬结算给达人。</p></div></li></ol><a href="#/mine">查看我的活动<Icon name="arrow-right" size={14}/></a></section>
      <div className="lab-entry"><Icon name="lab" size={17}/><span><strong>并发抢单演示</strong><small>观察多位达人同时抢一个名额</small></span><button className="icon-button" aria-label={labOpen ? '收起并发演示' : '打开并发演示'} aria-expanded={labOpen} onClick={() => setLabOpen(!labOpen)}><Icon name={labOpen ? 'close' : 'plus'} size={16}/></button></div>
    </aside></div>
    {labOpen && <section className="lab-panel"><div className="section-title"><h2><Icon name="lab" size={20}/>并发抢单演示</h2><span className="soft-label">教学工具</span></div><p>选择一个单名额活动，让多个演示达人同时抢名额。执行会真实占用活动名额；浏览器的少量并发仅用于观察结果。</p><div className="lab-controls"><select aria-label="演示目标活动" value={target} onChange={e => setTarget(e.target.value)} disabled={grabbing}><option value="">请选择招募中的活动</option>{eligible.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}</select><select aria-label="并发人数" value={count} onChange={e => setCount(Number(e.target.value))} disabled={grabbing}><option value={6}>6 人同时抢</option><option value={12}>12 人同时抢</option></select><button className="btn btn-primary" disabled={grabbing || !eligible.some(c => c.id === target)} onClick={() => void spikeGrab()}>{grabbing ? '正在执行…' : '开始演示'}</button></div>{grabMessage && <p className="banner info" role="status">{grabMessage}</p>}{grabLog.length > 0 && <div className="grab-log">{grabLog.map(r => <div key={r.label} className={`grab-row ${r.ok ? 'win' : ''}`}><Icon name={r.ok ? 'check' : 'close'} size={14}/><span>{r.label}</span><strong>{r.ok ? '抢到名额' : r.code}</strong><span>{r.ms} ms</span></div>)}</div>}</section>}
  </div>;
}
