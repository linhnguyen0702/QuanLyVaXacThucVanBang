import { useEffect, useRef, useState } from "react";
import {
  FaComments,
  FaPaperPlane,
  FaRobot,
  FaTimes,
  FaUser,
} from "react-icons/fa";
import { api } from "../../services/api";
import "./GuideChatbot.css";

const QUICK_QUESTIONS = [
  "Cách tải văn bằng PDF?",
  "Cách xác thực văn bằng?",
  "Văn bằng số có giá trị pháp lý không?",
];

export default function GuideChatbot({ activeTab }) {
  const [isOpen, setIsOpen] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState([
    {
      id: 1,
      role: "bot",
      text: "Xin chào! Mình là trợ lý AI hướng dẫn sử dụng hệ thống. Bạn cần hỗ trợ nội dung nào?",
    },
  ]);
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isTyping, isOpen]);

  const sendMessage = async (text) => {
    const content = text.trim();
    if (!content || isTyping) return;

    const history = messages.slice(-8).map((message) => ({
      role: message.role,
      text: message.text,
    }));
    setMessages((current) => [
      ...current,
      { id: Date.now(), role: "user", text: content },
    ]);
    setInput("");
    setIsTyping(true);

    try {
      const response = await api.sendGuideChatMessage(content, history);
      const answer = response?.success
        ? response.answer
        : "Không thể kết nối dịch vụ trò chuyện. Vui lòng thử lại hoặc mở mục Liên hệ hỗ trợ.";

      setMessages((current) => [
        ...current,
        { id: Date.now() + 1, role: "bot", text: answer },
      ]);
    } catch {
      setMessages((current) => [
        ...current,
        {
          id: Date.now() + 1,
          role: "bot",
          text: "Không thể kết nối máy chủ hướng dẫn. Vui lòng kiểm tra backend hoặc mở mục Liên hệ hỗ trợ.",
        },
      ]);
    } finally {
      setIsTyping(false);
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    sendMessage(input);
  };

  return (
    <div className={`guide-chat ${isOpen ? "guide-chat--open" : ""}`} data-active-tab={activeTab}>
      {isOpen && (
        <section className="guide-chat__panel" aria-label="Trò chuyện với trợ lý AI">
          <header className="guide-chat__header">
            <div className="guide-chat__avatar">
              <FaRobot />
            </div>
            <div className="guide-chat__heading">
              <strong>Trợ lý AI</strong>
              <span><i /> Đang trực tuyến</span>
            </div>
            <button
              type="button"
              className="guide-chat__close"
              onClick={() => setIsOpen(false)}
              aria-label="Đóng trò chuyện"
            >
              <FaTimes />
            </button>
          </header>

          <div className="guide-chat__messages" aria-live="polite">
            {messages.map((message) => (
              <div
                key={message.id}
                className={`guide-chat__message guide-chat__message--${message.role}`}
              >
                {message.role === "bot" ? (
                  <div className="guide-chat__bot-icon"><FaRobot /></div>
                ) : (
                  <div className="guide-chat__user-icon"><FaUser /></div>
                )}
                <div className="guide-chat__bubble">{message.text}</div>
              </div>
            ))}

            {isTyping && (
              <div className="guide-chat__message guide-chat__message--bot">
                <div className="guide-chat__bot-icon"><FaRobot /></div>
                <div className="guide-chat__bubble guide-chat__typing">
                  <span /><span /><span />
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {messages.length === 1 && (
            <div className="guide-chat__quick">
              {QUICK_QUESTIONS.map((question) => (
                <button type="button" key={question} onClick={() => sendMessage(question)}>
                  {question}
                </button>
              ))}
            </div>
          )}

          <form className="guide-chat__form" onSubmit={handleSubmit}>
            <input
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Nhập câu hỏi của bạn..."
              aria-label="Nội dung câu hỏi"
            />
            <button type="submit" disabled={!input.trim() || isTyping} aria-label="Gửi tin nhắn">
              <FaPaperPlane />
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        className="guide-chat__launcher"
        onClick={() => setIsOpen((current) => !current)}
        aria-label={isOpen ? "Đóng trợ lý AI" : "Mở trợ lý AI"}
      >
        {isOpen ? <FaTimes /> : <FaComments />}
        {!isOpen && <span>Hỏi trợ lý AI</span>}
      </button>
    </div>
  );
}
