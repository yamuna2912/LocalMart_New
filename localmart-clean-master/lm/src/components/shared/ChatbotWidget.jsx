import React, { useState, useRef, useEffect } from 'react';
import { answerQuery } from '../../utils/chatbotEngine';

const SUGGESTIONS = [
  'Onions under ₹35 near me',
  'Which shop do you trust for milk?',
  'Cheapest rice nearby',
  'What is trust score?',
];

function renderBold(text) {
  // supports simple **bold** markers from the engine, nothing fancier
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((p, i) =>
    p.startsWith('**') && p.endsWith('**')
      ? <strong key={i}>{p.slice(2, -2)}</strong>
      : <React.Fragment key={i}>{p}</React.Fragment>
  );
}

function VendorResultCard({ v, recommended }) {
  return (
    <div className={`chatbot-vendor-card ${recommended ? 'recommended' : ''}`}>
      {recommended && <div className="chatbot-vendor-badge">Recommended</div>}
      <div className="chatbot-vendor-name">{v.name}</div>
      <div className="chatbot-vendor-meta">
        <span className="chatbot-vendor-price">₹{v.price}</span>
        <span>·</span>
        <span>{v.distanceKm} km</span>
        <span>·</span>
        <span>Trust {v.trustScore}</span>
      </div>
      <div className={`chatbot-vendor-status ${v.status}`}>{v.status === 'open' ? 'Open now' : 'Closed'}</div>
    </div>
  );
}

export default function ChatbotWidget() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState([
    { id: 'welcome', from: 'bot', text: "Hi! I'm your LocalMart shopping assistant 🛍️ Ask me about products, prices, or trusted vendors nearby." },
  ]);
  const scrollRef = useRef(null);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, open]);

  const send = (text) => {
    const q = (text ?? input).trim();
    if (!q) return;
    const userMsg = { id: `u-${Date.now()}`, from: 'user', text: q };
    const reply = answerQuery(q);
    const botMsg = { id: `b-${Date.now()}`, from: 'bot', ...reply };
    setMessages(m => [...m, userMsg, botMsg]);
    setInput('');
  };

  return (
    <>
      <button
        className="chatbot-fab"
        onClick={() => setOpen(o => !o)}
        aria-label="Open shopping assistant"
      >
        {open ? '✕' : '💬'}
      </button>

      {open && (
        <div className="chatbot-panel">
          <div className="chatbot-header">
            <div className="chatbot-header-title">
              <span className="chatbot-header-dot" />
              LocalMart Assistant
            </div>
            <button className="chatbot-close" onClick={() => setOpen(false)}>✕</button>
          </div>

          <div className="chatbot-body" ref={scrollRef}>
            {messages.map(m => (
              <div key={m.id} className={`chatbot-msg ${m.from}`}>
                <div className="chatbot-bubble">
                  <div className="chatbot-bubble-text">{renderBold(m.text)}</div>

                  {m.vendors && (
                    <div className="chatbot-vendor-list">
                      {m.vendors.map(v => (
                        <VendorResultCard key={v.vendorId} v={v} recommended={v.vendorId === m.recommendedId} />
                      ))}
                    </div>
                  )}

                  {m.products && (
                    <div className="chatbot-chip-row">
                      {m.products.map(p => (
                        <button key={p.id} className="chatbot-chip" onClick={() => send(p.name)}>
                          {p.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          {messages.length <= 1 && (
            <div className="chatbot-suggestions">
              {SUGGESTIONS.map(s => (
                <button key={s} className="chatbot-suggestion-chip" onClick={() => send(s)}>{s}</button>
              ))}
            </div>
          )}

          <div className="chatbot-input-row">
            <input
              className="chatbot-input"
              type="text"
              placeholder="Ask about a product or vendor…"
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && send()}
            />
            <button className="chatbot-send" onClick={() => send()}>➤</button>
          </div>
        </div>
      )}
    </>
  );
}
