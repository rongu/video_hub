import React, { useState, useCallback, useRef, useEffect } from 'react';
import { PlayCircle, Edit2, Trash2, Save, X, Bookmark, FileText, HelpCircle, Headphones, LayoutTemplate, Code2 } from 'lucide-react';
import { type Video, tr_h } from '../../services/firebase'; 

interface VideoListItemProps {
    video: Video; 
    index: number;
    onEditVideo: (videoId: string, newTitle: string) => void;
    onDeleteVideo: (video: Video) => void; 
    onViewVideo: (video: Video) => void; 
    className?: string; 
    // [NEW] Prop tùy chọn: Nếu được truyền vào, sẽ dùng hàm này thay vì Edit Inline
    onEditStart?: (video: Video) => void;
}

const VideoListItem: React.FC<VideoListItemProps> = ({ 
    video, index, onViewVideo, onEditVideo, onDeleteVideo, className = '',
    onEditStart // [NEW] Destructuring prop mới
}) => {
    const titleStr = tr_h(video.title as any);
    const [isEditing, setIsEditing] = useState(false);
    const [newTitle, setNewTitle] = useState(titleStr);
    const [loading, setLoading] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        setNewTitle(titleStr);
    }, [titleStr]);

    const startEdit = useCallback((e: React.MouseEvent) => {
        e.stopPropagation();
        
        // [UPDATED] Nếu có onEditStart, gọi nó và return luôn (Bỏ qua Inline Edit)
        if (onEditStart) {
            onEditStart(video);
            return;
        }

        setIsEditing(true);
        setTimeout(() => inputRef.current?.focus(), 0);
    }, [onEditStart, video]);

    const cancelEdit = useCallback((e: React.MouseEvent) => {
        e.stopPropagation();
        setNewTitle(titleStr); 
        setIsEditing(false);
    }, [titleStr]);
    
    const handleViewClick = useCallback(() => {
        if (!isEditing) {
            onViewVideo(video);
        }
    }, [isEditing, onViewVideo, video]);

    const handleSave = useCallback(async (e: React.FormEvent) => {
        e.preventDefault();
        e.stopPropagation(); 
        
        if (newTitle === titleStr || newTitle.trim() === '') {
            setIsEditing(false);
            return;
        }

        setLoading(true);
        try {
            await onEditVideo(video.id, newTitle); 
            setIsEditing(false);
        } catch (error) {
            console.error("Lỗi khi cập nhật tiêu đề:", error);
        } finally {
            setLoading(false);
        }
    }, [video.id, titleStr, newTitle, onEditVideo]);

    const handleDeleteClick = useCallback((e: React.MouseEvent) => {
        e.stopPropagation();
        onDeleteVideo(video); 
    }, [video, onDeleteVideo]);

    const renderTypeIcon = () => {
        if (video.type === 'quiz') return <HelpCircle className="flex-shrink-0 h-8 w-8 text-orange-500 ml-4 hover:text-orange-600 transition" />;
        if (video.type === 'text') return <FileText className="flex-shrink-0 h-8 w-8 text-green-500 ml-4 hover:text-green-600 transition" />;
        if (video.type === 'html') return <Code2 className="flex-shrink-0 h-8 w-8 text-violet-500 ml-4 hover:text-violet-600 transition" />;
        if (video.type === 'audio') return <Headphones className="flex-shrink-0 h-8 w-8 text-amber-500 ml-4 hover:text-amber-600 transition" />;
        if (video.type === 'custom') return <LayoutTemplate className="flex-shrink-0 h-8 w-8 text-pink-500 ml-4 hover:text-pink-600 transition" />;
        return <PlayCircle className="flex-shrink-0 h-8 w-8 text-[#1A73E8] ml-4 hover:text-blue-700 transition" />;
    };

    if (isEditing) {
        return (
            <div className={`flex items-center p-4 bg-blue-50 border-2 border-[#1A73E8] rounded-xl shadow-lg transition duration-300 ${className}`}>
                <div className="flex-shrink-0 w-8 text-lg font-bold text-[#1A73E8] mr-4 text-center">
                    #{index + 1}
                </div>
                
                <form onSubmit={handleSave} className="flex-grow flex items-center space-x-2">
                    <input
                        ref={inputRef}
                        type="text"
                        value={newTitle}
                        onChange={(e) => setNewTitle(e.target.value)}
                        onClick={(e) => e.stopPropagation()}
                        className="argon-input flex-grow p-2 disabled:bg-gray-100"
                        disabled={loading}
                    />
                    
                    <button type="submit" disabled={loading} className="p-2 bg-green-500 text-white rounded-full hover:bg-green-600 transition disabled:opacity-50"><Save size={18} /></button>
                    <button type="button" onClick={cancelEdit} disabled={loading} className="p-2 bg-red-500 text-white rounded-full hover:bg-red-600 transition disabled:opacity-50"><X size={18} /></button>
                </form>
            </div>
        );
    }

    return (
        <div 
            onClick={handleViewClick}
            className={`flex items-center p-4 bg-white rounded-xl shadow-sm hover:shadow-md transition duration-300 cursor-pointer border border-gray-200 hover:border-[#1A73E8] ${className}`}
        >
            <div className="flex-shrink-0 w-8 text-lg font-bold text-[#1A73E8] mr-4 text-center">
                #{index + 1}
            </div>
            <div className="flex-grow overflow-hidden">
                <div className="flex items-center space-x-2">
                     {video.type && video.type !== 'video' && (
                        <span className={`flex-shrink-0 text-[10px] uppercase font-bold px-1.5 py-0.5 rounded text-white ${
                            video.type === 'quiz' ? 'bg-orange-400' : 
                            video.type === 'text' ? 'bg-green-400' :
                            video.type === 'html' ? 'bg-violet-400' :
                            video.type === 'audio' ? 'bg-amber-400' :
                            'bg-pink-400'
                        }`}>
                            {video.type === 'custom' ? 'Interactive' : video.type}
                        </span>
                    )}
                    <p className="text-gray-800 font-semibold truncate hover:text-[#1A73E8]">{titleStr}</p>
                </div>
                
                <div className="text-xs text-gray-500 mt-1 flex items-center space-x-2">
                    <Bookmark size={14} className="text-[#1A73E8]"/>
                    <span className="font-medium truncate">
                        ID: {video.sessionId}
                    </span>
                </div>
            </div>

            <div className="flex space-x-2 ml-4 flex-shrink-0">
                <button onClick={startEdit} className="p-2 text-[#1A73E8] hover:bg-blue-50 rounded-full transition"><Edit2 size={18} /></button>
                <button onClick={handleDeleteClick} className="p-2 text-red-500 hover:bg-red-100 rounded-full transition"><Trash2 size={18} /></button>
            </div>
            
            {renderTypeIcon()}
        </div>
    );
};

export default VideoListItem;