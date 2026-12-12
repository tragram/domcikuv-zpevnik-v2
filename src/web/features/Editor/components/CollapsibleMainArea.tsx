import { cn } from "~/lib/utils";
import { useEffect, useState } from "react";
import useLocalStorageState from "use-local-storage-state";

interface CollapsibleMainAreaProps {
    /** Stable, untranslated id used for the persisted collapse state. */
    panelId: string;
    title: React.ReactNode;
    className?: string;
    children: React.ReactNode;
}

const CollapsibleMainArea: React.FC<CollapsibleMainAreaProps> = ({ panelId, title, className, children}) => {
    const [isCollapsed, setIsCollapsed] = useLocalStorageState<boolean>(`editor/${panelId}-collapsed`, { defaultValue: false });
    const [isHovered, setIsHovered] = useState(false);
    // Collapsing is meant for small screens; a large screen fits all panels,
    // so a persisted collapse (e.g. from a phone session) is reset on load.
    // Mount-only on purpose — collapsing manually on a desktop must stick
    // for the rest of the session.
    useEffect(() => {
        if (window.matchMedia("(min-width: 1024px)").matches) {
            setIsCollapsed(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return (isCollapsed ?
        <div className='flex flex-col  w-full h-fit md:h-full md:w-fit '>
            <div className='flex h-full font-extrabold p-2 border-primary border-4 rounded-md hover:bg-primary/30'>
                <h1 className="font-extrabold w-full text-2xl text-center text-primary md:[writing-mode:vertical-rl] md:rotate-180" onClick={() => { setIsCollapsed(false); setIsHovered(false) }}>
                    {title}
                </h1>
            </div>
        </div>
        :
        <div className={cn('flex flex-col overflow-hidden min-w-52 border-4 border-primary rounded-md',
            'w-full md:w-0 md:flex-grow',
            className)}>
            <h1
                className="md:order-last font-extrabold text-2xl md:text-3xl relative text-center text-primary-foreground cursor-pointer bg-primary md:pt-2 md:pb-1 pb-2 pt-1"
                onClick={() => setIsCollapsed(true)}
                onMouseEnter={() => setIsHovered(true)}
                onMouseLeave={() => setIsHovered(false)}
            >
                <div className="flex items-center justify-center">
                    <div className={cn("w-0 h-0 border-t-8 border-b-8 border-l-8 border-t-transparent border-b-transparent border-l-primary-foreground ml-2", isHovered ? "" : "opacity-0 select-none")}></div>
                    <span className='mx-4'>{title}</span>
                    <div className={cn("w-0 h-0 border-t-8 border-b-8 border-r-8 border-t-transparent border-b-transparent border-r-primary-foreground mr-2", isHovered ? "" : "opacity-0 select-none")}></div>
                </div>
            </h1>
            <div className="overflow-y-auto flex-grow">
                {children}
            </div>
        </div >
    );
};

export default CollapsibleMainArea;
