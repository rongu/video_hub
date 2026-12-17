import {
    collection, doc, serverTimestamp, writeBatch, increment, query, where, orderBy, onSnapshot,
    getDoc, getDocs, deleteField, type DocumentReference, type WriteBatch,
} from 'firebase/firestore';
import { ref, uploadBytesResumable, getDownloadURL, deleteObject } from 'firebase/storage';
import { v4 as uuidv4 } from 'uuid';
import { getFirestoreDb, getFirebaseStorage, getVideosCollectionRef, getCourseDocRef, getCoursesCollectionRef, type MultilingualField } from './config';

// ✅ RE-EXPORT CÁC HÀM SDK CHO UI COMPONENTS
export { ref, uploadBytesResumable, getDownloadURL };

// =================================================================
// 1. ĐỊNH NGHĨA TYPE
// =================================================================

export type LessonType = 'video' | 'quiz' | 'text' | 'html' | 'custom' | 'audio';

export interface BlockAudio {
    id: string;
    url: string;
    name: string;
}

export interface BlockImage {
    id: string;
    url: string;
    caption?: string;
    isSpoiler?: boolean; 
}

export interface BlockQuiz {
    id: string;
    question: string;
    answers: string[];
    correctIndex: number;
    explanation?: string;
}

export interface BlockVideo {
    id: string;
    name: string;
    url: string;
}

export interface BlockVocabulary {
    id: string;
    word: string;
    ipa: string;
    meaningVi: string;
    meaningJa: string;
    note?: string;
}

export interface BlockVocabularyGroup {
    id: string;
    title?: string;
    vocabularies: BlockVocabulary[];
}

// [NEW] Interface cho Ngữ pháp
export interface BlockGrammar {
    id: string;
    usage: string;       // Cách dùng
    explanationVi: string;
    explanationJa: string;
    example: string;     // Ví dụ
}

export interface LessonBlock {
    id: string;
    description?: string;
    audios?: BlockAudio[];
    images?: BlockImage[];
    quizzes?: BlockQuiz[];
    videos?: BlockVideo[];
    
    // Vocabulary Groups (Giữ nguyên của bạn)
    vocabularyGroups?: BlockVocabularyGroup[];
    
    // [DEPRECATED] Support legacy data
    vocabularies?: BlockVocabulary[]; 
    vocabularyListTitle?: string;

    // [NEW] Grammar
    grammars?: BlockGrammar[];
    grammarTitle?: string;

    // [NEW] Markdown bình thường
    markdownContent?: string;
}

export interface Video {
    id: string;
    courseId: string;
    sessionId: string;
    title: MultilingualField;
    adminId: string;
    createdAt: number;
    type?: LessonType;
    videoUrl?: string;       
    storagePath?: string;    
    content?: string;        
    contentChunkCount?: number; // > 0: nội dung lớn, nằm trong subcollection "chunks" (content để trống)
    quizData?: string; 
    audioUrl?: string; 
    blockData?: LessonBlock[]; 
}

export const generateVideoId = () => uuidv4();

const getVideoDocRef = (courseId: string, videoId: string) => {
    const videosRef = getVideosCollectionRef(courseId);
    return doc(videosRef, videoId);
}

// =================================================================
// 1b. NỘI DUNG LỚN (chia chunk vì Firestore giới hạn 1 MiB / document)
// =================================================================

const MAX_CONTENT_BYTES = 5 * 1024 * 1024; // 5MB — một lần commit của Firestore tối đa 10 MiB
// Tính theo ký tự: 1 ký tự tối đa 3 bytes UTF-8 nên mỗi chunk ≤ 900KB kể cả khi toàn tiếng Việt / Nhật
const CONTENT_CHUNK_CHARS = 300_000;

const splitContent = (text: string): string[] => {
    const chunks: string[] = [];
    let start = 0;
    while (start < text.length) {
        let end = Math.min(start + CONTENT_CHUNK_CHARS, text.length);
        // Không cắt giữa surrogate pair (emoji...), nếu không ký tự đó sẽ bị hỏng khi lưu
        const last = text.charCodeAt(end - 1);
        if (end < text.length && last >= 0xd800 && last <= 0xdbff) end--;
        chunks.push(text.slice(start, end));
        start = end;
    }
    return chunks;
};

const getChunksCollectionRef = (videoRef: DocumentReference) => collection(videoRef, 'chunks');

/** Thêm vào batch lệnh xoá các chunk [from, count) của một bài học. */
export const deleteContentChunks = (
    batch: WriteBatch, videoRef: DocumentReference, count: number | undefined, from = 0,
): void => {
    for (let i = from; i < (count ?? 0); i++) batch.delete(doc(getChunksCollectionRef(videoRef), String(i)));
};

/** Ghi các chunk (nếu cần) vào batch, trả về nội dung inline và số chunk để lưu ở document bài học. */
const writeContent = (
    batch: WriteBatch, videoRef: DocumentReference, text: string,
): { content: string; chunkCount: number } => {
    if (text.length <= CONTENT_CHUNK_CHARS) return { content: text, chunkCount: 0 };

    const bytes = new TextEncoder().encode(text).length;
    if (bytes > MAX_CONTENT_BYTES) {
        throw new Error(`Nội dung quá lớn (${(bytes / (1024 * 1024)).toFixed(1)}MB, tối đa ${MAX_CONTENT_BYTES / (1024 * 1024)}MB).`);
    }
    const chunks = splitContent(text);
    chunks.forEach((data, index) => {
        batch.set(doc(getChunksCollectionRef(videoRef), String(index)), { index, total: chunks.length, data });
    });
    return { content: '', chunkCount: chunks.length };
};

/** Lấy nội dung đầy đủ của bài học, tự ghép lại nếu đã bị chia chunk. */
export async function loadVideoContent(courseId: string, video: Video): Promise<string> {
    if (!video.contentChunkCount) return video.content ?? '';
    const snap = await getDocs(query(getChunksCollectionRef(getVideoDocRef(courseId, video.id)), orderBy('index', 'asc')));
    if (snap.empty || snap.size !== snap.docs[0].data().total) {
        throw new Error('Không tải được đầy đủ nội dung bài học. Vui lòng tải lại trang.');
    }
    return snap.docs.map(d => d.data().data as string).join('');
}

// =================================================================
// 2. CÁC HÀM XỬ LÝ (ADD, UPDATE, DELETE...)
// =================================================================

export async function addVideo(
    courseId: string, 
    sessionId: string, 
    title: MultilingualField, 
    videoUrl: string, 
    storagePath: string, 
    adminId: string, 
    videoId: string,
    type: LessonType = 'video',
    content: MultilingualField = '',
    quizData: string = '',
    blockData: LessonBlock[] = [], 
    audioUrl: string = ''          
): Promise<void> {
    const db = getFirestoreDb();
    const batch = writeBatch(db);
    const vRef = doc(getVideosCollectionRef(courseId), videoId);
    const sRef = doc(getCoursesCollectionRef(), courseId, 'sessions', sessionId);

    const docData: any = { 
        courseId, sessionId, title, adminId, createdAt: serverTimestamp(), type 
    };

    if (type === 'video') {
        docData.videoUrl = videoUrl;
        docData.storagePath = storagePath;
    } else if (type === 'text' || type === 'html') {
        docData.content = content;
    } else if (type === 'quiz') {
        docData.quizData = quizData;
    } else if (type === 'audio') {
        docData.audioUrl = audioUrl;
        docData.storagePath = storagePath; 
        docData.content = content; 
    } else if (type === 'custom') {
        docData.blockData = blockData;     
        docData.storagePath = storagePath; 
    }

    if (typeof docData.content === 'string') {
        const { content: inline, chunkCount } = writeContent(batch, vRef, docData.content);
        docData.content = inline;
        if (chunkCount > 0) docData.contentChunkCount = chunkCount;
    }

    batch.set(vRef, docData);
    batch.update(getCourseDocRef(courseId), { videoCount: increment(1), updatedAt: serverTimestamp() });
    batch.update(sRef, { videoCount: increment(1), updatedAt: serverTimestamp() });
    await batch.commit();
}

export const subscribeToVideos = (courseId: string, sessionId: string | null, callback: (videos: Video[]) => void): (() => void) => {
    const colRef = getVideosCollectionRef(courseId);
    const q = sessionId 
        ? query(colRef, where('sessionId', '==', sessionId), orderBy('createdAt', 'asc')) 
        : query(colRef, orderBy('createdAt', 'asc'));

    return onSnapshot(q, (snap) => {
        callback(snap.docs.map(d => ({ id: d.id, ...d.data(), createdAt: d.data().createdAt?.toMillis() || Date.now() } as Video)));
    });
};

export const deleteVideo = async (courseId: string, sessionId: string, videoId: string, storagePath: string): Promise<void> => {
    const db = getFirestoreDb();
    const batch = writeBatch(db);
    const sRef = doc(getCoursesCollectionRef(), courseId, 'sessions', sessionId);
    
    if (storagePath) {
        await deleteObject(ref(getFirebaseStorage(), storagePath)).catch((err) => {
            console.warn("Could not delete object at path (might be a folder):", storagePath, err);
        });
    }

    const vRef = getVideoDocRef(courseId, videoId);
    const snap = await getDoc(vRef);
    deleteContentChunks(batch, vRef, snap.data()?.contentChunkCount);
    batch.delete(vRef);
    batch.update(getCourseDocRef(courseId), { videoCount: increment(-1), updatedAt: serverTimestamp() });
    batch.update(sRef, { videoCount: increment(-1), updatedAt: serverTimestamp() });
    await batch.commit();
};

export async function updateVideo(
    courseId: string, 
    videoId: string, 
    updateData: Partial<Video> 
): Promise<void> {
    const videoDocRef = getVideoDocRef(courseId, videoId);
    const validData = Object.entries(updateData).reduce((acc, [key, value]) => {
        if (value !== undefined) acc[key] = value;
        return acc;
    }, {} as any);

    const batch = writeBatch(getFirestoreDb());
    if (typeof validData.content === 'string') {
        const oldCount = (await getDoc(videoDocRef)).data()?.contentChunkCount;
        const { content, chunkCount } = writeContent(batch, videoDocRef, validData.content);
        deleteContentChunks(batch, videoDocRef, oldCount, chunkCount); // chunk thừa của bản cũ
        validData.content = content;
        validData.contentChunkCount = chunkCount > 0 ? chunkCount : deleteField();
    }
    batch.update(videoDocRef, validData);
    await batch.commit();
}