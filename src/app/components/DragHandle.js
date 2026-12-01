import * as Icon from "react-bootstrap-icons";
import styles from "./styles/DragHandle.module.css";

// The grip at the left edge of a card in the bookmark list's edit mode. `handle` comes from <SortableItem>.
const DragHandle = ({ handle, label, className = '' }) =>
{
    return (
        <button
            type="button"
            ref={handle.setActivatorNodeRef}
            {...handle.attributes}
            {...handle.listeners}
            className={`${styles.handle} ${className}`}
            title="拖曳排序"
            aria-label={`拖曳排序 ${label || ''}`.trim()}
        >
            <Icon.GripVertical size={20} />
        </button>
    );
};

export default DragHandle;
