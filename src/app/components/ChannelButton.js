import styles from './styles/ChannelButton.module.css';

const ChannelButton = ({ text, onClick, isSelected }) => {
    return (
        <button
            type="button"
            className={isSelected ? styles.tabActive : styles.tab}
            aria-pressed={isSelected}
            onClick={onClick}
        >
            {text}
        </button>
    );
};

export default ChannelButton;
