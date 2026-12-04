import React from 'react';

/**
 * Render một trang HTML đầy đủ trong iframe sandbox (KHÔNG có allow-same-origin):
 * script trong trang chạy ở origin riêng, không truy cập được Firebase auth,
 * cookie hay localStorage của app.
 */
const HtmlFrame: React.FC<{ html: string; title: string; className?: string }> = ({ html, title, className }) => (
    <iframe
        title={title}
        srcDoc={html}
        sandbox="allow-scripts allow-forms allow-popups allow-modals"
        className={`w-full border-0 bg-white ${className ?? ''}`}
    />
);

export default HtmlFrame;
