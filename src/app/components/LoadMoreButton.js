import { Spinner } from 'react-bootstrap';

const LoadMoreButton = ({ text, onClick, isLoading }) => {
    return (
        <button type="button" className="ui-btn" onClick={onClick} disabled={isLoading}>
            {text}
            {isLoading && <Spinner animation="border" size="sm" variant="secondary" />}
        </button>
    );
};

export default LoadMoreButton;
