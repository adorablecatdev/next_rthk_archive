import { Spinner } from 'react-bootstrap';
import styles from './styles/Loading.module.css';

const Loading = ({ showLoading }) => {
    if (!showLoading) return null;

    return (
        <div className={styles.overlay} role="status" aria-live="polite">
            <div className={styles.box}>
                <Spinner animation="border" size="sm" />
                <span>載入中…</span>
            </div>
        </div>
    );
};

export default Loading;
