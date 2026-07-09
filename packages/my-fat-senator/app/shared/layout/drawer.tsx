import { Link } from "@remix-run/react"
import { PropsWithChildren } from "react"

import { ModelRendererProps } from "../model-renderer-props"

interface DrawerProps extends ModelRendererProps {
	fullScreen?: boolean;
}

export default function Drawer(props: PropsWithChildren<DrawerProps>) {
	const heightClass = props.fullScreen ? 'application-height-full' : 'application-height';

	return (
		<div className={`drawer ${heightClass} transition-all duration-300`}>
			<input id="my-drawer" type="checkbox" className="drawer-toggle" />
			<div className="drawer-content p-5">
				{ props.children }
			</div>
			{/* Keep the sidebar mounted and hide it with CSS in full-screen mode to
			    avoid tearing down / rebuilding the subtree on every chrome toggle. */}
			<div className={`drawer-side ${props.fullScreen ? 'hidden' : ''}`}>
				<label htmlFor="my-drawer" aria-label="close sidebar" className="drawer-overlay"></label>
				<ul className="menu bg-base-200 text-base-content min-h-full w-80 p-4">
					<li><Link prefetch="intent" to="/votes">Votes</Link></li>
				</ul>
			</div>
		</div>
	)
}
