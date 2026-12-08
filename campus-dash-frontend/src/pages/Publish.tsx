import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { api, fans, TYPE_ICON, TYPE_TEXT, yuan } from '../api';

const FOLLOWER_PRESETS = [0, 1000, 5000, 10000];
import Icon from '../components/Icon';
import './taskPages.css';
import './mobilePublish.css';

const CATEGORIES = [
  { type: 'DELIVERY', description: '到店品尝，写一篇真实测评', example: '街角咖啡新店开业：到店品尝招牌拿铁，发布图文笔记' },
  { type: 'BUY', description: '新品上市，邀请达人先体验', example: '秋季限定栗子蛋糕体验：到店试吃并发布体验笔记' },
  { type: 'QUEUE', description: '环境出片，打卡种草', example: '门店焕新打卡：拍摄 9 张环境图并发布打卡笔记' },
  { type: 'OTHER', description: '直播、视频等其他合作形式', example: '周末到店拍摄一条 30 秒探店短视频' },
];

function initialValues() {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  const requestedType = params.get('type') || 'DELIVERY';
  const type = CATEGORIES.some((item) => item.type === requestedType) ? requestedType : 'DELIVERY';
  return { type, title: params.get('template') || '' };
}

/** 使用十进制拆分，避免浮点数把分值转换出误差。 */
function parseReward(value: string): number | null {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value.trim())) return null;
  const [whole, decimal = ''] = value.trim().split('.');
  const cents = Number(whole) * 100 + Number(decimal.padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}

function useMobilePublish() {
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 600px)').matches);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 600px)');
    const update = () => setMobile(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return mobile;
}

export default function Publish() {
  const mobile = useMobilePublish();
  const [step, setStep] = useState<1 | 2>(1);
  const [initial] = useState(initialValues);
  const [title, setTitle] = useState(initial.title);
  const [reward, setReward] = useState('15');
  const [minFollowers, setMinFollowers] = useState(0);
  const [type, setType] = useState(initial.type);
  const [balance, setBalance] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [published, setPublished] = useState<{ id: string; title: string; rewardCents: number } | null>(null);
  const submitting = useRef(false);
  const rewardCents = parseReward(reward);
  const category = CATEGORIES.find((item) => item.type === type)!;

  useEffect(() => {
    let active = true;
    api.wallet().then((wallet) => { if (active) setBalance(wallet.availableCents); }).catch(() => {});
    return () => { active = false; };
  }, []);

  const validateTitle = () => {
    if (!title.trim()) { setError('请描述一下你需要的帮助。'); return false; }
    if (title.trim().length > 64) { setError('请将活动内容控制在 64 字以内，方便达人快速了解探店要求。'); return false; }
    return true;
  };

  const changeStep = (nextStep: 1 | 2) => {
    setError(null);
    setStep(nextStep);
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const nextStep = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (validateTitle()) changeStep(2);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting.current) return;
    setError(null);
    if (!validateTitle()) return;
    if (rewardCents === null) { setError('请输入大于 0 的金额，最多保留两位小数。'); return; }
    submitting.current = true;
    setBusy(true);
    try {
      const result = await api.publish({ title: title.trim(), rewardCents, slotTotal: 1, type, minFollowers });
      setPublished({ id: result.errandId, title: title.trim(), rewardCents });
      window.dispatchEvent(new Event('dash:changed'));
      api.wallet().then((wallet) => setBalance(wallet.availableCents)).catch(() => {});
    } catch (err) {
      setError(err instanceof Error ? err.message : '暂时没有发布成功，请稍后再试。');
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  const publishAgain = () => {
    setPublished(null);
    setTitle('');
    changeStep(1);
  };

  if (mobile && published) return (
    <div className="mobile-publish mobile-publish-done">
      <section className="mobile-publish-result" aria-live="polite">
        <div className="mobile-publish-result-icon"><Icon name="check" size={34} /></div>
        <h1>发布成功</h1>
        <p>等待达人抢名额</p>
        <div className="mobile-publish-receipt">
          <span className="mobile-publish-receipt-label"><Icon name={TYPE_ICON[type]} size={18} />{TYPE_TEXT[type]}</span>
          <h2>{published.title}</h2>
          <div><span>已托管报酬</span><strong>{yuan(published.rewardCents)}</strong></div>
        </div>
        <p className="mobile-publish-result-note"><Icon name="shield" size={15} />笔记验收通过后，报酬才会结算给达人</p>
      </section>
      <div className="mobile-publish-bottom mobile-publish-done-actions">
        <a className="btn btn-primary" href={`#/detail/${published.id}`}>查看活动进度<Icon name="arrow-right" size={18} /></a>
        <button className="mobile-publish-text-button" type="button" onClick={publishAgain}>再发一个活动</button>
      </div>
    </div>
  );

  if (mobile) return (
    <div className="mobile-publish">
      <div className="mobile-publish-progress" aria-label={`发布活动，第 ${step} 步，共 2 步`}>
        <div className={`mobile-publish-progress-item ${step === 1 ? 'is-current' : 'is-complete'}`}><span>{step === 2 ? <Icon name="check" size={12} /> : '1'}</span>填写需求</div>
        <div className="mobile-publish-progress-line" />
        <div className={`mobile-publish-progress-item ${step === 2 ? 'is-current' : ''}`}><span>2</span>设置报酬</div>
        <small>{step}/2</small>
      </div>
      <form onSubmit={step === 1 ? nextStep : submit} noValidate>
        <fieldset disabled={busy}>
          {step === 1 ? <>
            <div className="mobile-publish-intro"><h1>想邀请达人做什么？</h1><p>把好店介绍给更多人</p></div>
            <section className="mobile-publish-card mobile-publish-category">
              <h2>活动类型</h2>
              <div className="mobile-publish-types" role="group" aria-label="活动类型">
                {CATEGORIES.map((item) => <button type="button" key={item.type} aria-pressed={type === item.type} className={type === item.type ? 'is-selected' : ''} onClick={() => { setType(item.type); setError(null); }}><span><Icon name={TYPE_ICON[item.type]} size={24} /></span><strong>{TYPE_TEXT[item.type]}</strong>{type === item.type && <i><Icon name="check" size={10} /></i>}</button>)}
              </div>
            </section>
            <section className="mobile-publish-card mobile-publish-description">
              <label htmlFor="task-title">活动内容<span>写清物品、地点和注意事项</span></label>
              <textarea id="task-title" value={title} rows={4} maxLength={64} placeholder={`例如：${category.example}`} onChange={(event) => { setTitle(event.target.value); setError(null); }} aria-describedby="task-title-hint" aria-invalid={error && !title.trim() ? true : undefined} />
              <div id="task-title-hint" className="mobile-publish-count">{title.length}<span>/ 64 字</span></div>
            </section>
          </> : <>
            <div className="mobile-publish-intro"><h1>为这次探店，设一份报酬</h1><p>金额由你定，完成后再结算</p></div>
            <section className="mobile-publish-card mobile-publish-reward">
              <label htmlFor="task-reward">报酬金额<span>人民币</span></label>
              <div className="mobile-publish-amount"><span>¥</span><input id="task-reward" type="text" inputMode="decimal" value={reward} onChange={(event) => { setReward(event.target.value); setError(null); }} autoComplete="off" aria-describedby="task-reward-hint" /><small>元</small></div>
              <div className="mobile-publish-presets">{[5, 10, 15, 20, 30].map((amount) => <button type="button" className={rewardCents === amount * 100 ? 'is-selected' : ''} key={amount} onClick={() => { setReward(String(amount)); setError(null); }}>¥{amount}</button>)}</div>
              <div className="mobile-publish-balance" id="task-reward-hint"><span><Icon name="wallet" size={15} />{balance === null ? '发布时将校验钱包余额' : `可用余额 ${yuan(balance)}`}</span><a href="#/wallet">钱包<Icon name="arrow-right" size={14} /></a></div>
            </section>
            <section className="mobile-publish-card follower-gate">
              <label>达人粉丝门槛<span>低于门槛的达人无法抢名额</span></label>
              <div className="mobile-publish-presets">{FOLLOWER_PRESETS.map((n) => <button type="button" className={minFollowers === n ? 'is-selected' : ''} key={n} onClick={() => setMinFollowers(n)}>{n === 0 ? '不限' : `≥ ${fans(n)}`}</button>)}</div>
            </section>
            <section className="mobile-publish-card mobile-publish-summary">
              <div><span><Icon name={TYPE_ICON[type]} size={17} />{TYPE_TEXT[type]}</span><button type="button" onClick={() => changeStep(1)}>修改</button></div>
              <p>{title.trim()}</p>
              <span className="mobile-publish-summary-meta"><Icon name="user" size={14} />招募 1 位达人</span>
            </section>
            <p className="mobile-publish-escrow-note"><Icon name="shield" size={15} />发布后报酬由平台托管，笔记验收后结算。</p>
          </>}
        </fieldset>
        {error && <div className="mobile-publish-error" role="alert"><Icon name="info" size={16} />{error}</div>}
        <div className="mobile-publish-bottom">
          {step === 1 ? <button className="btn btn-primary" type="submit">下一步，设置报酬<Icon name="arrow-right" size={18} /></button> : <div className="mobile-publish-submit-row"><button className="mobile-publish-back" type="button" onClick={() => changeStep(1)} disabled={busy}><Icon name="arrow-left" size={17} />上一步</button><button className="btn btn-primary" type="submit" disabled={busy}>{busy ? '正在发布…' : '发布并托管'}{!busy && <Icon name="arrow-right" size={18} />}</button></div>}
        </div>
      </form>
    </div>
  );

  if (published) return (
    <div className="task-publish-page">
      <div className="page-head"><div><span className="eyebrow">CREATE A CAMPAIGN</span><h1>发布活动</h1><p>让真实的体验，替好店说话。</p></div></div>
      <section className="panel task-publish-success" aria-live="polite">
        <div className="task-success-icon"><Icon name="check" size={30} /></div>
        <span className="eyebrow">READY TO GO</span>
        <h2>活动已发布，等待达人抢名额</h2>
        <p>{published.title}</p>
        <div className="task-success-reward"><span>已托管报酬</span><strong>{yuan(published.rewardCents)}</strong></div>
        <p className="muted">笔记验收通过后，报酬会转入达人的钱包。</p>
        <div className="task-success-actions"><a className="btn btn-primary" href={`#/detail/${published.id}`}>查看活动进度 <Icon name="arrow-right" size={16} /></a><button className="btn btn-ghost" onClick={publishAgain}>再发一个活动</button></div>
        <span className="task-order-id">活动编号 {published.id}</span>
      </section>
    </div>
  );

  return (
    <div className="task-publish-page">
      <div className="page-head"><div><span className="eyebrow">CREATE A CAMPAIGN</span><h1>好店，值得被真实地看见</h1><p>写清探店要求，设好报酬，让真实达人来体验。</p></div><a className="btn btn-ghost" href="#/square"><Icon name="arrow-left" size={16} /> 返回广场</a></div>
      <div className="task-publish-layout">
        <form className="panel task-compose" onSubmit={submit} noValidate>
          <fieldset disabled={busy}>
            <div className="task-form-section">
              <div className="task-section-heading"><span className="task-step-number">01</span><div><h2>选择探店类型</h2><p>选一个类型，让合适的达人更容易找到你。</p></div></div>
              <div className="task-type-grid" role="group" aria-label="活动类型">
                {CATEGORIES.map((item) => <button type="button" key={item.type} aria-pressed={type === item.type} className={`task-type-option ${type === item.type ? 'is-selected' : ''}`} onClick={() => { setType(item.type); setError(null); }}><span className="task-type-symbol"><Icon name={TYPE_ICON[item.type]} size={21} /></span><span><strong>{TYPE_TEXT[item.type]}</strong><small>{item.description}</small></span><span className="task-selection-dot">{type === item.type && <Icon name="check" size={11} />}</span></button>)}
              </div>
            </div>
            <div className="task-form-section">
              <div className="task-section-heading"><span className="task-step-number">02</span><div><h2>写清探店要求</h2><p>到店时间、体验内容和发布要求，都可以写在这里。</p></div></div>
              <label className="task-field-label" htmlFor="task-title">活动内容 <span>必填</span></label>
              <textarea id="task-title" value={title} rows={4} maxLength={64} placeholder={`例如：${category.example}`} onChange={(event) => { setTitle(event.target.value); setError(null); }} aria-describedby="task-title-hint" />
              <div className="task-field-foot"><span id="task-title-hint">写清到店时间、体验内容与发布要求，合作更顺利。</span><span>{title.length} / 64 字</span></div>
            </div>
            <div className="task-form-section task-reward-section">
              <div className="task-section-heading"><span className="task-step-number">03</span><div><h2>为这次探店设一份报酬</h2><p>按探店工作量设置，发布时将从钱包托管。</p></div></div>
              <label className="task-field-label" htmlFor="task-reward">报酬金额 <span>人民币</span></label>
              <div className="task-reward-input"><span>¥</span><input id="task-reward" type="text" inputMode="decimal" value={reward} onChange={(event) => { setReward(event.target.value); setError(null); }} autoComplete="off" aria-describedby="task-reward-hint" /><span>元</span></div>
              <div className="task-price-presets">{[5, 10, 15, 20, 30].map((amount) => <button type="button" className={rewardCents === amount * 100 ? 'is-selected' : ''} key={amount} onClick={() => { setReward(String(amount)); setError(null); }}>¥{amount}</button>)}</div>
              <div className="task-balance-line" id="task-reward-hint"><span><Icon name="wallet" size={15} /> {balance === null ? '发布时将校验钱包余额' : `钱包可用 ${yuan(balance)}`}</span><a href="#/wallet">查看钱包 <Icon name="arrow-right" size={13} /></a></div>
              <label className="task-field-label follower-gate-label">达人粉丝门槛 <span>低于门槛的达人无法抢名额</span></label>
              <div className="task-price-presets">{FOLLOWER_PRESETS.map((n) => <button type="button" className={minFollowers === n ? 'is-selected' : ''} key={n} onClick={() => setMinFollowers(n)}>{n === 0 ? '不限' : `≥ ${fans(n)}`}</button>)}</div>
            </div>
          </fieldset>
          {error && <div className="banner warn" role="alert">{error}</div>}
          <div className="task-compose-footer"><span><Icon name="shield" size={17} /> 报酬托管，验收后结算</span><button className="btn btn-primary task-submit" type="submit" disabled={busy}>{busy ? '正在发布…' : '发布并托管'}{!busy && <Icon name="arrow-right" size={17} />}</button></div>
        </form>
        <aside className="task-publish-aside">
          <section className="panel task-preview"><div className="task-aside-heading"><span>活动预览</span><span className="task-live-tag">实时预览</span></div><div className="task-preview-symbol"><Icon name={TYPE_ICON[type]} size={28} /></div><span className="task-category-label">{TYPE_TEXT[type]}</span><h2 className={!title.trim() ? 'task-placeholder' : ''}>{title.trim() || '你的下一个探店活动，从这里开始'}</h2><div className="task-preview-meta"><span><Icon name="user" size={14} /> 招募 1 位达人{minFollowers > 0 ? ` · 粉丝 ≥ ${fans(minFollowers)}` : ''}</span><span>发布后开始招募</span></div><div className="task-preview-reward"><span>探店报酬</span><strong>{rewardCents === null ? '待填写' : yuan(rewardCents)}</strong></div></section>
          <section className="task-publish-guide"><div className="task-guide-title"><Icon name="shield" size={18} /><h3>每一步，都有记录</h3></div><ol><li><span>1</span><div><strong>发布并托管</strong><p>报酬由平台托管，等待达人抢名额。</p></div></li><li><span>2</span><div><strong>跟进探店进度</strong><p>确认档期、到店打卡、提交笔记，进度随时可查。</p></div></li><li><span>3</span><div><strong>验收后确认结算</strong><p>验收笔记后，再把报酬结算给达人。</p></div></li></ol><a href="#/mine">查看我发布的活动 <Icon name="arrow-right" size={14} /></a></section>
        </aside>
      </div>
    </div>
  );
}
