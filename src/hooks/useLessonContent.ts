import { useEffect, useState } from 'react';
import { loadVideoContent, type Video } from '../services/firebase';

interface LoadState {
    video: Video;
    content: string;
    error: boolean;
}

/** Nội dung của bài học đang chọn; tự tải và ghép các chunk nếu nội dung được chia nhỏ. */
export const useLessonContent = (courseId: string, video: Video | null) => {
    const [state, setState] = useState<LoadState | null>(null);
    const isChunked = !!video?.contentChunkCount;

    useEffect(() => {
        if (!video || !isChunked) return;
        let alive = true;
        loadVideoContent(courseId, video)
            .then(content => { if (alive) setState({ video, content, error: false }); })
            .catch(err => {
                console.error('Không tải được nội dung bài học:', err);
                if (alive) setState({ video, content: '', error: true });
            });
        return () => { alive = false; };
    }, [courseId, video, isChunked]);

    if (!isChunked) return { content: video?.content ?? '', loading: false, error: false };
    // State của bài trước đó không được dùng cho bài hiện tại
    if (state?.video !== video) return { content: '', loading: true, error: false };
    return { content: state.content, loading: false, error: state.error };
};
