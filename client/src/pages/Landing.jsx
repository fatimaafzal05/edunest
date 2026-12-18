import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Logo } from '../components/Layout.jsx';
import '../landing.css';

/* ---------- small mockup building blocks ---------- */
const Phone = ({ who, title, sub, children }) => (
  <div className="phone">
    <div className="notch" />
    <div className="ph-top"><span>9:41</span><span>•••</span></div>
    {who && <div className="ph-who">{who}</div>}
    {title && <div className="ph-title">{title}</div>}
    {sub && <div className="ph-sub">{sub}</div>}
    {children}
  </div>
);

const ATT = [['Ali Raza', 'P'], ['Daniyal Usman', 'A'], ['Hira Noor', 'P'], ['Maryam Khan', 'P'], ['Usman Tariq', 'L'], ['Zainab Ali', 'P']];
const AttendancePhone = () => (
  <Phone who="Teacher · Ms. Sana" title="Class 4 · B" sub="31 of 33 present">
    {ATT.map(([n, s]) => (
      <div className="ph-row" key={n}>
        <span className="av">{n[0]}</span><span className="grow">{n}</span>
        {['P', 'A', 'L'].map((k) => <span key={k} className={`pal ${s === k ? 'on ' + k : ''}`}>{k}</span>)}
      </div>
    ))}
  </Phone>
);

const WaPhone = ({ msgs }) => (
  <Phone who="WhatsApp · EduNest School" title={null}>
    <div className="wa-screen">
      {msgs.map(([me, t, time], i) => <div key={i} className={`wa-b ${me ? 'me' : ''}`}><span dangerouslySetInnerHTML={{ __html: t }} /><small>{time}{me ? '' : ' ✓✓'}</small></div>)}
    </div>
    <div className="wa-input"><span>Message</span><i>➤</i></div>
  </Phone>
);

const ReceiptPhone = () => (
  <Phone who="Counter · Family F-0231" title="Rs 18,500" sub="Paid in cash · 3 children">
    {[['Nov 2026', '9,500'], ['Dec 2026', '9,000']].map(([m, a]) => <div className="ph-row" key={m}><span className="grow">{m}</span><b>Rs {a}</b><span className="pal on P">✓</span></div>)}
    <div className="ph-note">Receipt R-10482 sent on WhatsApp to the guardian.</div>
  </Phone>
);

const DiaryPhone = () => (
  <Phone who="Parent app · Ayesha" title="Today's diary" sub="Class 2 · A · Thursday">
    {[['English', 'Learn the poem on page 34'], ['Maths', 'Exercise 5.2, questions 1–8'], ['Urdu', 'سبق نمبر ۶ کی املا']].map(([s, t]) => (
      <div className="ph-card" key={s}><b>{s}</b><span>{t}</span></div>
    ))}
    <div className="ph-note">Seen by 29 of 33 parents</div>
  </Phone>
);

const Laptop = () => (
  <div className="laptop">
    <div className="screen">
      <div className="lp-dash">
        <div className="lp-side">{Array.from({ length: 7 }).map((_, i) => <i key={i} className={i === 1 ? 'on' : ''} />)}</div>
        <div className="lp-main">
          <div className="lp-head"><b>Analytics</b><span>December 2026</span></div>
          <div className="lp-kpis">
            <div><small>Collected today</small><b>Rs 64,300</b></div>
            <div><small>This month</small><b>Rs 6.4 lac</b></div>
            <div><small>Attendance</small><b>91%</b></div>
            <div><small>Defaulters</small><b>19</b></div>
          </div>
          <div className="lp-row">
            <div className="lp-card lp-bars">
              <small>Billed vs collected</small>
              <div className="bars">{[55, 62, 48, 70, 66, 80, 74, 90].map((h, i) => <span key={i}><i style={{ height: h + '%' }} /><i className="b" style={{ height: h * 0.82 + '%' }} /></span>)}</div>
            </div>
            <div className="lp-card lp-donut">
              <small>Where's the money?</small>
              <div className="donut"><b>82%</b></div>
            </div>
          </div>
        </div>
      </div>
    </div>
    <div className="base" />
  </div>
);

/* ---------- content ---------- */
const DAY = [
  { t: '7:50', ap: 'AM', tag: 'QR gate', h: 'Children walk in. Attendance takes care of itself.', p: 'A phone camera, webcam or USB scanner reads each ID card at the gate. Late arrivals are marked on their own, and teachers can still tap a register in under a minute.', mock: <AttendancePhone /> },
  { t: '8:30', ap: 'AM', tag: 'WhatsApp', h: 'Parents know before the first period ends.', p: 'Absent children trigger a polite message from the school\'s own WhatsApp number. Replies land in the helpdesk, not on a teacher\'s personal phone.', mock: <WaPhone msgs={[[false, 'Assalam-o-Alaikum. <b>Daniyal (Class 4-B)</b> is marked <b class="red">absent</b> today. Reply if this is a mistake.', '8:30 AM'], [true, 'He has a fever, will come tomorrow', '8:41 AM'], [false, 'Get well soon. Leave noted for today ✅', '8:42 AM']]} /> },
  { t: '11:15', ap: 'AM', tag: 'Fee counter', h: 'One family, one search, one receipt.', p: 'Siblings share one ledger. The clerk takes cash for every child at once, the oldest month clears first, and the receipt goes to the guardian on WhatsApp.', mock: <ReceiptPhone /> },
  { t: '3:05', ap: 'PM', tag: 'Parent app', h: 'Homework that actually reaches home.', p: 'Teachers post the diary from their phone. Parents read it the same afternoon, and the school can see exactly who opened it.', mock: <DiaryPhone /> },
  { t: '9:00', ap: 'PM', tag: 'AI assistant', h: 'The owner asks. The school answers.', p: 'Ask in English, Urdu or Roman Urdu on WhatsApp. The assistant reads live data and replies in seconds — it never changes anything.', mock: <WaPhone msgs={[[true, 'Aaj kitni fees aayi aur kitne bachay absent thay?', '9:00 PM'], [false, 'Aaj <b>Rs 64,300</b> collect hui (7 receipts). Hazri <b>89%</b> rahi — 15 bachay absent, sab se zyada Class 6-B mein (4).', '9:00 PM']]} /> },
];

const MODULES = [
  ['₨', 'Family fee ledger', 'Sibling challans, arrears, funds, late fees and a bill reference number for bank and wallet payments.'],
  ['▦', 'QR attendance', 'Gate scanning or a one-tap register, with instant absence alerts to parents.'],
  ['A+', 'Exams & report cards', 'Your own grade bands, automatic positions, broadsheets and printable report cards.'],
  ['⇄', 'Double-entry books', 'Fees, expenses and salaries post themselves. Trial balance, P&L and balance sheet are always ready.'],
  ['◷', 'Payroll & HR', 'Salary slips with absence deductions, loans, staff attendance and experience letters.'],
  ['◉', 'Parent app', 'Attendance, results, homework, notices, dues and payment proofs for all their children.'],
  ['✆', 'WhatsApp from your number', 'Alerts, receipts and circulars sent through WAHA, with a full delivery log.'],
  ['✎', 'Online admissions', 'A public form for your school, an inquiry pipeline and one-click enrolment.'],
  ['⛨', 'Roles & audit log', '80 permissions, teacher section limits, and a tamper-evident history of every change.'],
];

const AI = [
  ['Ask anything', 'Owners and parents get answers from live data on the web and on WhatsApp.'],
  ['Report-card remarks', 'A thoughtful, specific remark for every student, written in one click.'],
  ['Smart fee reminders', 'Personal reminders in Roman Urdu, Urdu or English — firmer only when dues are old.'],
  ['Bilingual circulars', 'Three bullet points in, a polished English + Urdu notice out.'],
  ['Monday briefing', 'n8n sends the owner a weekly summary with a watch list.'],
  ['Human handoff', 'Complaints and leave requests go to a person in Chatwoot, with the AI\'s triage note.'],
];

const QUESTIONS = [
  ['Aaj kitni fees collect hui?', 'Aaj Rs 64,300 collect hui — 7 receipts, 3 bank transfers aur 4 cash.'],
  ['Which families owe 2+ months?', '19 families owe more than two months, Rs 1.1 lac in total. Top: Asif Hussain (Rs 28,000).'],
  ['Class 5 ke top 3 kaun hain?', 'First Term mein: 1) Areeba Hussain 94%, 2) Ahmed Raza 91%, 3) Hira Noor 89%.'],
  ['اس مہینے کا منافع کتنا ہے؟', 'اس مہینے کی آمدنی 6.4 لاکھ اور اخراجات 4.2 لاکھ ہیں، یعنی منافع 2.2 لاکھ روپے۔'],
];

const COMPARE = [
  ['Daily attendance with parent alerts', 'no', 'no', 'yes'],
  ['Sibling fee ledger with arrears', 'no', 'Manual formulas', 'yes'],
  ['Defaulter list that updates itself', 'no', 'no', 'yes'],
  ['Report cards with positions', 'By hand', 'Manual', 'yes'],
  ['Balanced books (trial balance, P&L)', 'no', 'no', 'yes'],
  ['Parents see results on their phone', 'no', 'no', 'yes'],
  ['Ask questions in Urdu, get answers', 'no', 'no', 'yes'],
];

const FAQ = [
  ['Do we need new hardware?', 'No. Attendance works with any phone camera, a webcam or a cheap USB barcode scanner. Everything else runs in the browser.'],
  ['Which WhatsApp number sends the alerts?', 'Your school\'s own number, linked once with a QR code. There are no per-message charges from us.'],
  ['Can the AI change our data?', 'No. The assistant is strictly read-only. Collecting fees or editing marks always needs a staff login.'],
  ['Can parents see other students?', 'Never. A parent login is tied to one family and every request is checked on the server.'],
  ['How do we move from registers or Excel?', 'Send your sheets and students, families and classes are imported for you. Most schools are live within a day.'],
  ['Who is billed?', 'Only active students. Alumni, withdrawn students and admission inquiries are free.'],
];

const PLANS = [
  ['basic', 'Starter', 5, ['Students, families and classes', 'Family fees and challans', 'Double-entry ledger', 'Core reports']],
  ['pro', 'Growth', 8, ['Everything in Starter', 'Fee counter and bill numbers', 'Payroll, loans and slips', 'Roles, permissions, audit log', 'Owner AI assistant']],
  ['elite', 'Campus', 16, ['Everything in Growth', 'QR attendance, exams, diary', 'Parent app and helpdesk', 'WhatsApp alerts and circulars', 'Online admissions, multi-campus', 'All AI features']],
];

function DemoChat() {
  const [open, setOpen] = useState(false);
  const [log, setLog] = useState([[false, 'Hi! I\'m the EduNest assistant. Tap a question to see how I answer a school owner.']]);
  const ask = ([q, a]) => setLog((l) => [...l, [true, q], [false, a]]);
  return (
    <>
      {open && (
        <div className="demo-chat" role="dialog" aria-label="EduNest AI demo">
          <div className="dc-head"><Logo light /><button className="dc-x" onClick={() => setOpen(false)} aria-label="Close">×</button></div>
          <div className="dc-log">{log.map(([me, t], i) => <div key={i} className={`wa-b ${me ? 'me' : ''}`}>{t}</div>)}</div>
          <div className="dc-chips">{QUESTIONS.map((q) => <button key={q[0]} onClick={() => ask(q)}>{q[0]}</button>)}</div>
        </div>
      )}
      <button className="fab" onClick={() => setOpen(!open)} aria-label="Try the AI assistant">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 18.5V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H7.5L4 20" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /><path d="M8.5 9.5h7M8.5 12.5h4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
      </button>
    </>
  );
}

export default function Landing() {
  const [students, setStudents] = useState(400);
  const [yearly, setYearly] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const billed = Math.max(200, students);
  const price = (rate) => Math.round(billed * rate * (yearly ? 0.8 : 1));

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 10);
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);

  useEffect(() => {
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && e.target.classList.add('in')), { threshold: 0.12 });
    document.querySelectorAll('.lp .reveal').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  return (
    <div className="lp">
      <nav className={`lp-nav ${scrolled ? 'solid' : ''}`}>
        <Link to="/"><Logo light /></Link>
        <div className="lp-links">
          <a className="hide-m" href="#day">How it works</a>
          <a className="hide-m" href="#features">Features</a>
          <a className="hide-m" href="#ai">AI</a>
          <a className="hide-m" href="#pricing">Pricing</a>
          <Link className="pill ghost" to="/login">Sign in</Link>
          <Link className="pill light" to="/register">Get started</Link>
        </div>
      </nav>

      <header className="lp-hero">
        <div className="glow" aria-hidden="true" />
        <div className="eyebrow"><span className="dot" />Cloud school ERP · Made for private K-12 schools</div>
        <h1>Run the school. <em>Skip the paperwork.</em></h1>
        <p className="urdu lp-urdu">فیس، حاضری، نتائج اور حسابات — سب ایک جگہ</p>
        <p className="lead">Family fee ledgers, QR attendance, report cards, double-entry books and a parent app — plus an AI assistant that answers owners and parents on WhatsApp.</p>
        <div className="cta-row">
          <Link className="pill mint lg" to="/register">Create your school <span className="tag">Free setup</span></Link>
          <Link className="pill ghost lg" to="/login">Open the live demo</Link>
        </div>
        <div className="trust">
          <span>✓ Urdu & English</span><span>✓ Your own WhatsApp number</span><span>✓ From Rs 5 / student</span>
        </div>
        <div className="reveal hero-device"><Laptop /></div>
      </header>

      <section className="lp-sec" id="day">
        <div className="wrap">
          <div className="sec-head reveal">
            <span className="chip">A day at school</span>
            <h2>From the morning gate to the owner's <em>evening check-in.</em></h2>
          </div>
          <div className="day">
            {DAY.map((d) => (
              <div className="day-step reveal" key={d.t + d.ap}>
                <div className="day-text">
                  <div className="clock">{d.t}<small>{d.ap}</small><span className="chip mint">{d.tag}</span></div>
                  <h3>{d.h}</h3>
                  <p>{d.p}</p>
                </div>
                <div className="day-mock">{d.mock}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="lp-sec alt" id="features">
        <div className="wrap">
          <div className="sec-head reveal">
            <span className="chip">Modules</span>
            <h2>Everything the office does, <em>in one place.</em></h2>
          </div>
          <div className="mod-grid">
            {MODULES.map(([ic, h, p]) => <div className="mod reveal" key={h}><div className="ic" aria-hidden="true">{ic}</div><h3>{h}</h3><p>{p}</p></div>)}
          </div>
        </div>
      </section>

      <section className="lp-sec" id="ai">
        <div className="wrap ai-split">
          <div className="reveal">
            <span className="chip mint">EduNest AI</span>
            <h2>Ask your school a question. <em>Get an answer.</em></h2>
            <p className="soft">The assistant only reads. It never collects fees, edits marks or sends messages on its own — and parents only ever see their own children.</p>
            <div className="ai-list">
              {AI.map(([h, p]) => <div key={h}><b>{h}</b><span>{p}</span></div>)}
            </div>
          </div>
          <div className="reveal ai-phone">
            <WaPhone msgs={[[true, 'Kal kaun kaun absent tha Class 6-B mein?', '7:12 AM'], [false, 'Kal Class 6-B mein <b>4 bachay</b> absent thay: Hamza, Fatima, Bilal aur Sara. Hamza teesri dafa is hafte absent hai.', '7:12 AM'], [true, 'Hamza ki fees ka kya status hai?', '7:13 AM'], [false, 'Hamza ki family par <b>Rs 9,500</b> baqi hain (December). November clear hai.', '7:13 AM']]} />
          </div>
        </div>
      </section>

      <section className="lp-sec stats-band">
        <div className="wrap stats">
          {[['80', 'granular permissions'], ['24', 'read-only AI lookups'], ['3', 'languages: EN, اردو, Roman'], ['1 day', 'typical go-live']].map(([v, l]) => (
            <div key={l} className="reveal"><b>{v}</b><span>{l}</span></div>
          ))}
        </div>
      </section>

      <section className="lp-sec alt">
        <div className="wrap">
          <div className="sec-head reveal">
            <span className="chip">Why switch</span>
            <h2>Paper and Excel can't send <em>an alert at 8:30.</em></h2>
          </div>
          <div className="cmp reveal">
            <div className="cmp-row head"><span>Workflow</span><span>Registers</span><span>Excel</span><span className="us">EduNest</span></div>
            {COMPARE.map((r) => (
              <div className="cmp-row" key={r[0]}>
                <span>{r[0]}</span>
                {r.slice(1).map((c, i) => <span key={i} className={i === 2 ? 'us' : ''}>{c === 'yes' ? <i className="yes">✓</i> : c === 'no' ? <i className="no">—</i> : <small>{c}</small>}</span>)}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="lp-sec" id="pricing">
        <div className="wrap">
          <div className="sec-head reveal">
            <span className="chip">Pricing</span>
            <h2>Pay per active student. <em>Setup is free.</em></h2>
          </div>
          <div className="calc reveal">
            <label>
              <span>Active students <b>{students}</b></span>
              <input type="range" min="50" max="2000" step="10" value={students} onChange={(e) => setStudents(Number(e.target.value))} />
            </label>
            <div className="toggle" role="group" aria-label="Billing period">
              <button className={!yearly ? 'on' : ''} onClick={() => setYearly(false)}>Monthly</button>
              <button className={yearly ? 'on' : ''} onClick={() => setYearly(true)}>Yearly −20%</button>
            </div>
          </div>
          {students < 200 && <p className="soft small center">Billing starts at 200 students.</p>}
          <div className="plans">
            {PLANS.map(([k, name, rate, feats]) => (
              <div key={k} className={`plan reveal ${k === 'pro' ? 'hot' : ''}`}>
                <div className="row between"><h3>{name}</h3>{k === 'pro' && <span className="chip mint">Most popular</span>}</div>
                <div className="soft small">Rs {rate} per student / month</div>
                <div className="amt">Rs {price(rate).toLocaleString('en-PK')}<small>/mo</small></div>
                <ul>{feats.map((f) => <li key={f}>{f}</li>)}</ul>
                <Link className={`pill lg ${k === 'pro' ? 'mint' : 'ghost'}`} to="/register">Start with {name}</Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="lp-sec alt" id="faq">
        <div className="wrap faq-split">
          <div className="sec-head reveal" style={{ textAlign: 'left' }}>
            <span className="chip">FAQ</span>
            <h2>Questions schools <em>ask us.</em></h2>
            <p className="soft">Still unsure? Open the live demo — every screen is real.</p>
          </div>
          <div className="faq-list">
            {FAQ.map(([q, a]) => <details key={q}><summary>{q}<i>+</i></summary><p>{a}</p></details>)}
          </div>
        </div>
      </section>

      <section className="lp-sec">
        <div className="wrap final reveal">
          <div className="glow" aria-hidden="true" />
          <h2>Your school, running smoother <em>by next week.</em></h2>
          <p className="urdu lp-urdu">آج ہی شروع کریں</p>
          <div className="cta-row">
            <Link className="pill mint lg" to="/register">Create your school</Link>
            <Link className="pill ghost lg" to="/login">Try the demo</Link>
          </div>
        </div>
      </section>

      <footer className="lp-foot">
        <div className="wrap foot-grid">
          <div><Logo light /><p>School management with an AI assistant, made for private schools in Pakistan.</p></div>
          <div><b>Product</b><a href="#features">Features</a><a href="#ai">AI assistant</a><a href="#pricing">Pricing</a></div>
          <div><b>Get started</b><Link to="/register">Create a school</Link><Link to="/login">Sign in</Link><a href="#faq">FAQ</a></div>
          <div><b>Parents</b><Link to="/login">Parent portal</Link><span>Sign in with your CNIC</span></div>
        </div>
        <div className="wrap foot-bottom">© {new Date().getFullYear()} EduNest</div>
      </footer>

      <DemoChat />
    </div>
  );
}
