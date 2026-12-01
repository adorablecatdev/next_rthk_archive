import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

// Makes one card of the bookmark list draggable. Only used in edit mode.
// `children` is a function receiving the drag handle props, to be given to <DragHandle> inside the card:
// dragging starts from the grip only, so the card's own buttons / links keep working and touch scrolling is not hijacked.
const SortableItem = ({ id, children }) => {
    const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
        id,
    });

    const style = {
        transform: CSS.Translate.toString(transform),
        transition,
        position: 'relative',
        zIndex: isDragging ? 10 : undefined,
        borderRadius: 'var(--radius-md)',
        boxShadow: isDragging ? 'var(--shadow-lg)' : undefined,
        // lets the card inside fill the grid cell exactly as it does outside edit mode
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr)',
        minWidth: 0,
    };

    return (
        <div ref={setNodeRef} style={style}>
            {children({ setActivatorNodeRef, attributes, listeners })}
        </div>
    );
};

export default SortableItem;
