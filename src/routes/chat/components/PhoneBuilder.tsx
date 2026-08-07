import { useRef, useState, type ComponentType, type FormEvent } from 'react';
import {
	MessageSquare,
	Eye,
	FolderOpen,
	Cloud,
	ArrowRight,
	Image as ImageIcon,
	LoaderCircle,
	RefreshCw,
	ExternalLink,
	X,
} from 'lucide-react';
import clsx from 'clsx';
import { motion } from 'framer-motion';
import { UserMessage, AIMessage } from './messages';
import { PhaseTimeline } from './phase-timeline';
import { PreviewIframe } from './preview-iframe';
import { DeploymentControls } from './deployment-controls';
import { FileExplorer } from './file-explorer';
import { ImageAttachmentPreview } from '@/components/image-attachment-preview';
import { Copy } from './copy';
import { useAutoScroll } from '@/hooks/use-auto-scroll';
import type { FileType, PhaseTimelineItem } from '../hooks/use-chat';
import type { ChatMessage } from '../utils/message-helpers';
import type { ProjectStage } from '../utils/project-stage-helpers';
import type { BlueprintType, ImageAttachment, AppDetailsData } from '@/api-types';
import { SUPPORTED_IMAGE_MIME_TYPES as IMAGE_MIME_TYPES } from '@/api-types';
import { sendWebSocketMessage } from '../utils/websocket-helpers';
import type { WebSocket } from 'partysocket';

type MobileTab = 'chat' | 'preview' | 'files' | 'deploy';

export interface PhoneBuilderProps {
	chatId?: string;
	appTitle?: string;
	appLoading: boolean;
	query?: string;
	displayQuery: string;
	app?: AppDetailsData | null;

	mainMessage?: ChatMessage;
	otherMessages: ChatMessage[];

	newMessage: string;
	setNewMessage: (v: string) => void;
	onNewMessage: (e: FormEvent) => void;
	isChatDisabled: boolean;
	isRunning: boolean;
	isGenerating: boolean;
	isGeneratingBlueprint: boolean;
	isDebugging: boolean;
	isThinking: boolean;

	images: ImageAttachment[];
	addImages: (files: File[]) => void;
	removeImage: (id: string) => void;
	clearImages: () => void;
	isProcessingImages: boolean;

	websocket: WebSocket | undefined;

	files: FileType[];
	streamedBootstrapFiles: FileType[];
	activeFile?: FileType;
	handleFileClick: (file: FileType) => void;

	previewUrl?: string;
	blueprint?: BlueprintType;
	shouldRefreshPreview: boolean;

	projectStages: ProjectStage[];
	phaseTimeline: PhaseTimelineItem[];
	isPreviewDeploying: boolean;
	runtimeErrorCount: number;
	staticIssueCount: number;
	progress: number;
	total: number;

	isPhase1Complete: boolean;
	isDeploying: boolean;
	cloudflareDeploymentUrl?: string;
	deploymentError?: string;
	isRedeployReady: boolean;
	isGenerationPaused: boolean;
	handleDeployToCloudflare: (instanceId: string) => void;
	handleStopGeneration: () => void;
	handleResumeGeneration: () => void;
	appId?: string;
	appVisibility?: 'public' | 'private';
	onVisibilityUpdate?: (v: 'public' | 'private') => void;

	isGitHubExportReady: boolean;
	onGitHubExportOpen: () => void;
	onResetDialogOpen: () => void;
}

function NavTab({
	icon: Icon,
	label,
	active,
	onClick,
	badge,
}: {
	icon: ComponentType<{ className?: string }>;
	label: string;
	active: boolean;
	onClick: () => void;
	badge?: number;
}) {
	return (
		<button
			type="button"
			onClick={onClick}
			className={clsx(
				'flex flex-col items-center justify-center gap-0.5 flex-1 py-2 transition-colors relative',
				'min-h-[56px]',
				active
					? 'text-accent'
					: 'text-text-tertiary hover:text-text-secondary',
			)}
			aria-label={label}
		>
			<div className="relative">
				<Icon className="size-5" />
				{badge !== undefined && badge > 0 && (
					<span className="absolute -top-1 -right-1 bg-accent text-white text-[9px] rounded-full min-w-[14px] h-[14px] flex items-center justify-center px-0.5 leading-none">
						{badge > 99 ? '99+' : badge}
					</span>
				)}
			</div>
			<span className="text-[10px] font-medium leading-none">{label}</span>
			{active && (
				<motion.div
					layoutId="phone-builder-tab-indicator"
					className="absolute top-0 left-1/4 right-1/4 h-0.5 bg-accent rounded-b-full"
					transition={{ duration: 0.2 }}
				/>
			)}
		</button>
	);
}

export function PhoneBuilder(props: PhoneBuilderProps) {
	const {
		chatId,
		appTitle,
		appLoading,
		displayQuery,
		mainMessage,
		otherMessages,
		newMessage,
		setNewMessage,
		onNewMessage,
		isChatDisabled,
		isRunning,
		isGenerating,
		isGeneratingBlueprint,
		isDebugging,
		isThinking,
		images,
		addImages,
		removeImage,
		isProcessingImages,
		websocket,
		files,
		streamedBootstrapFiles,
		activeFile,
		handleFileClick,
		previewUrl,
		blueprint,
		shouldRefreshPreview,
		projectStages,
		phaseTimeline,
		isPreviewDeploying,
		runtimeErrorCount,
		staticIssueCount,
		progress,
		total,
		isPhase1Complete,
		isDeploying,
		cloudflareDeploymentUrl,
		deploymentError,
		isRedeployReady,
		isGenerationPaused,
		handleDeployToCloudflare,
		handleStopGeneration,
		handleResumeGeneration,
		appId,
		appVisibility,
		onVisibilityUpdate,
		isGitHubExportReady,
		onGitHubExportOpen,
	} = props;

	const [activeTab, setActiveTab] = useState<MobileTab>('chat');
	const [manualRefreshTrigger, setManualRefreshTrigger] = useState(0);
	const previewRef = useRef<HTMLIFrameElement>(null);
	const imageInputRef = useRef<HTMLInputElement>(null);
	const messagesContainerRef = useRef<HTMLDivElement>(null);

	const { scrollToBottom } = useAutoScroll(messagesContainerRef, {
		behavior: 'smooth',
		watch: [props.mainMessage, props.otherMessages],
	});

	const MAX_WORDS = 4000;
	const countWords = (text: string) =>
		text.trim().split(/\s+/).filter((w) => w.length > 0).length;

	const totalFiles = files.length + streamedBootstrapFiles.length;

	const handleSubmit = (e: FormEvent) => {
		onNewMessage(e);
		requestAnimationFrame(() => scrollToBottom());
	};

	return (
		<div className="flex flex-col h-full min-h-0 text-text-primary">
			{/* Panel content area */}
			<div className="flex-1 min-h-0 relative">
				{/* Chat panel */}
				<div
					className={clsx(
						'absolute inset-0 flex flex-col',
						activeTab !== 'chat' && 'pointer-events-none opacity-0',
					)}
				>
					<div
						ref={messagesContainerRef}
						className="flex-1 overflow-y-auto min-h-0 chat-messages-scroll"
					>
						<div className="pt-4 px-4 pb-4 text-sm flex flex-col gap-5">
							{appLoading ? (
								<div className="flex items-center gap-2 text-text-tertiary">
									<LoaderCircle className="size-4 animate-spin" />
									Loading app...
								</div>
							) : (
								<>
									{appTitle && (
										<div className="text-base font-semibold mb-1">
											{appTitle}
										</div>
									)}
									<UserMessage message={displayQuery} />
								</>
							)}

							{mainMessage && (
								<AIMessage
									message={mainMessage.content}
									isThinking={mainMessage.ui?.isThinking}
									toolEvents={mainMessage.ui?.toolEvents}
								/>
							)}

							{otherMessages
								.filter(
									(m) => m.role === 'assistant' && m.ui?.isThinking,
								)
								.map((m) => (
									<div key={m.conversationId} className="mb-4">
										<AIMessage
											message={m.content}
											isThinking
											toolEvents={m.ui?.toolEvents}
										/>
									</div>
								))}

							{isThinking &&
								!otherMessages.some((m) => m.ui?.isThinking) && (
									<div className="mb-4">
										<AIMessage
											message="Planning next phase..."
											isThinking
										/>
									</div>
								)}

							<PhaseTimeline
								projectStages={projectStages}
								phaseTimeline={phaseTimeline}
								files={files}
								view="editor"
								activeFile={activeFile}
								onFileClick={handleFileClick}
								isThinkingNext={isThinking}
								isPreviewDeploying={isPreviewDeploying}
								progress={progress}
								total={total}
								parentScrollRef={messagesContainerRef}
								onViewChange={() => {
									setActiveTab('preview');
								}}
								chatId={chatId}
								isDeploying={isDeploying}
								handleDeployToCloudflare={handleDeployToCloudflare}
								runtimeErrorCount={runtimeErrorCount}
								staticIssueCount={staticIssueCount}
								isDebugging={isDebugging}
								isGenerating={isGenerating}
								isThinking={isThinking}
							/>

							{otherMessages
								.filter((m) => !m.ui?.isThinking)
								.map((m) => {
									if (m.role === 'assistant') {
										return (
											<AIMessage
												key={m.conversationId}
												message={m.content}
												isThinking={m.ui?.isThinking}
												toolEvents={m.ui?.toolEvents}
											/>
										);
									}
									return (
										<UserMessage
											key={m.conversationId}
											message={m.content}
										/>
									);
								})}
						</div>
					</div>

					{/* Sticky prompt input */}
					<form
						onSubmit={handleSubmit}
						className="shrink-0 px-3 py-3 bg-bg-3 border-t border-border-primary"
					>
						<input
							ref={imageInputRef}
							type="file"
							accept={IMAGE_MIME_TYPES.join(',')}
							multiple
							onChange={(e) => {
								const fileList = Array.from(e.target.files || []);
								if (fileList.length > 0) addImages(fileList);
								e.target.value = '';
							}}
							className="hidden"
							disabled={isChatDisabled}
						/>
						{images.length > 0 && (
							<div className="mb-2">
								<ImageAttachmentPreview
									images={images}
									onRemove={removeImage}
									compact
								/>
							</div>
						)}
						<div className="flex items-end gap-2">
							<textarea
								value={newMessage}
								onChange={(e) => {
									const val = e.target.value;
									if (countWords(val) <= MAX_WORDS) {
										setNewMessage(val);
										const ta = e.currentTarget;
										ta.style.height = 'auto';
										ta.style.height =
											Math.min(ta.scrollHeight, 120) + 'px';
									}
								}}
								onKeyDown={(e) => {
									if (e.key === 'Enter' && !e.shiftKey) {
										e.preventDefault();
										handleSubmit(e as unknown as FormEvent);
									}
								}}
								disabled={isChatDisabled}
								placeholder={
									isDebugging
										? 'Deep debugging in progress...'
										: isChatDisabled
											? 'Waiting for blueprint...'
											: isRunning
												? 'Chat while generating...'
												: 'Chat with AI...'
								}
								rows={1}
								className="flex-1 bg-bg-2 border border-text-primary/10 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-white/20 text-text-primary placeholder:text-text-primary/50 disabled:opacity-50 disabled:cursor-not-allowed resize-none no-scrollbar min-h-[44px] max-h-[120px]"
								style={{ height: 'auto', minHeight: '44px' }}
								ref={(ta) => {
									if (ta) {
										ta.style.height = 'auto';
										ta.style.height =
											Math.min(ta.scrollHeight, 120) + 'px';
									}
								}}
							/>
							<div className="flex items-center gap-1 shrink-0 compact-btn">
								{(isGenerating ||
									isGeneratingBlueprint ||
									isDebugging) && (
									<button
										type="button"
										onClick={() => {
											if (websocket)
												sendWebSocketMessage(
													websocket,
													'stop_generation',
												);
										}}
										className="p-2.5 rounded-lg hover:bg-red-500/10 text-text-tertiary hover:text-red-500 transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center"
										aria-label="Stop generation"
									>
										<X className="size-4" strokeWidth={2} />
									</button>
								)}
								<button
									type="button"
									onClick={() => imageInputRef.current?.click()}
									disabled={isChatDisabled || isProcessingImages}
									className="p-2.5 rounded-lg hover:bg-bg-3 text-text-secondary hover:text-text-primary transition-colors disabled:opacity-50 min-h-[44px] min-w-[44px] flex items-center justify-center"
									aria-label="Upload image"
								>
									<ImageIcon className="size-4" strokeWidth={1.5} />
								</button>
								<button
									type="submit"
									disabled={!newMessage.trim() || isChatDisabled}
									className="p-2.5 rounded-lg bg-accent/90 hover:bg-accent/80 disabled:opacity-50 disabled:cursor-not-allowed disabled:bg-transparent text-white disabled:text-text-primary transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center"
									aria-label="Send message"
								>
									<ArrowRight className="size-4" />
								</button>
							</div>
						</div>
					</form>
				</div>

				{/* Preview panel */}
				<div
					className={clsx(
						'absolute inset-0 flex flex-col',
						activeTab !== 'preview' && 'pointer-events-none opacity-0',
					)}
				>
					{previewUrl ? (
						<>
							<div className="shrink-0 flex items-center gap-2 px-3 h-11 border-b border-border-primary bg-bg-2 compact-btn">
								<span className="flex-1 text-sm font-mono text-text-tertiary truncate">
									{blueprint?.title ?? 'Preview'}
								</span>
								<Copy text={previewUrl} />
								<button
									type="button"
									className="p-2 hover:bg-bg-3 rounded-lg transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center"
									onClick={() =>
										setManualRefreshTrigger(Date.now())
									}
									aria-label="Refresh preview"
								>
									<RefreshCw className="size-4 text-text-secondary" />
								</button>
								<a
									href={previewUrl}
									target="_blank"
									rel="noopener noreferrer"
									className="p-2 hover:bg-bg-3 rounded-lg transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center"
									aria-label="Open preview in new tab"
								>
									<ExternalLink className="size-4 text-text-secondary" />
								</a>
							</div>
							<div className="flex-1 min-h-0">
								<PreviewIframe
									src={previewUrl}
									ref={previewRef}
									className="w-full h-full border-0"
									title="Preview"
									shouldRefreshPreview={shouldRefreshPreview}
									manualRefreshTrigger={manualRefreshTrigger}
									webSocket={websocket}
								/>
							</div>
						</>
					) : (
						<div className="flex-1 flex flex-col items-center justify-center gap-3 px-6 text-center">
							<Eye className="size-10 text-text-tertiary/40" />
							<div className="text-text-tertiary text-sm">
								{isGenerating || isGeneratingBlueprint || isRunning
									? 'Generating your app — preview will appear here when ready.'
									: 'No preview available yet. Start building to see a preview.'}
							</div>
							{(isGenerating ||
								isGeneratingBlueprint ||
								isRunning) && (
								<div className="flex items-center gap-2 text-accent text-sm">
									<LoaderCircle className="size-4 animate-spin" />
									Building...{' '}
									{total > 0
										? `${progress}/${total} phases`
										: ''}
								</div>
							)}
						</div>
					)}
				</div>

				{/* Files panel */}
				<div
					className={clsx(
						'absolute inset-0 flex flex-col',
						activeTab !== 'files' && 'pointer-events-none opacity-0',
					)}
				>
					<div className="shrink-0 flex items-center justify-between px-4 h-11 border-b border-border-primary bg-bg-2">
						<span className="text-sm font-medium">Files</span>
						{totalFiles > 0 && (
							<span className="text-xs text-text-tertiary">
								{totalFiles} file{totalFiles !== 1 ? 's' : ''}
							</span>
						)}
					</div>
					{totalFiles > 0 ? (
						<div className="flex-1 min-h-0 overflow-y-auto">
							<FileExplorer
								files={files.length > 0 ? files : streamedBootstrapFiles}
								bootstrapFiles={streamedBootstrapFiles}
								currentFile={activeFile}
								onFileClick={(file) => {
									handleFileClick(file);
									setActiveTab('chat');
								}}
							/>
						</div>
					) : (
						<div className="flex-1 flex flex-col items-center justify-center gap-3 px-6 text-center">
							<FolderOpen className="size-10 text-text-tertiary/40" />
							<div className="text-text-tertiary text-sm">
								No files generated yet. Files will appear here as your app is built.
							</div>
						</div>
					)}
				</div>

				{/* Deploy panel */}
				<div
					className={clsx(
						'absolute inset-0 flex flex-col overflow-y-auto',
						activeTab !== 'deploy' && 'pointer-events-none opacity-0',
					)}
				>
					<div className="shrink-0 flex items-center px-4 h-11 border-b border-border-primary bg-bg-2">
						<span className="text-sm font-medium">Deploy</span>
					</div>

					<div className="flex-1 px-4 py-4 flex flex-col gap-4">
						{chatId ? (
							<>
								<DeploymentControls
									isPhase1Complete={isPhase1Complete}
									isDeploying={isDeploying}
									deploymentUrl={cloudflareDeploymentUrl}
									instanceId={chatId}
									isRedeployReady={isRedeployReady}
									deploymentError={deploymentError}
									appId={appId}
									appVisibility={appVisibility}
									isGenerating={isGenerating || isGeneratingBlueprint}
									isPaused={isGenerationPaused}
									onDeploy={handleDeployToCloudflare}
									onStopGeneration={handleStopGeneration}
									onResumeGeneration={handleResumeGeneration}
									onVisibilityUpdate={onVisibilityUpdate}
								/>

								{/* GitHub export */}
								<div className="border border-border-primary rounded-lg p-4">
									<div className="flex items-center justify-between gap-3">
										<div>
											<div className="text-sm font-medium">GitHub Export</div>
											<div className="text-xs text-text-tertiary mt-0.5">
												{isGitHubExportReady
													? 'Export your project to a GitHub repository'
													: 'Available after Phase 1 completes'}
											</div>
										</div>
										<button
											type="button"
											onClick={
												isGitHubExportReady
													? onGitHubExportOpen
													: undefined
											}
											disabled={!isGitHubExportReady}
											className={clsx(
												'shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors min-h-[44px]',
												isGitHubExportReady
													? 'bg-gray-800 hover:bg-gray-900 text-white'
													: 'bg-bg-3 text-text-tertiary cursor-not-allowed border border-border-primary',
											)}
										>
											GitHub
										</button>
									</div>
								</div>

								{/* Cloudflare deployment link if deployed */}
								{cloudflareDeploymentUrl && (
									<div className="border border-accent/20 bg-accent/5 rounded-lg p-4">
										<div className="text-sm font-medium text-text-primary mb-1">
											Deployed
										</div>
										<div className="flex items-center gap-2">
											<a
												href={cloudflareDeploymentUrl}
												target="_blank"
												rel="noopener noreferrer"
												className="flex-1 text-xs text-accent truncate underline underline-offset-2"
											>
												{cloudflareDeploymentUrl}
											</a>
											<Copy text={cloudflareDeploymentUrl} />
										</div>
									</div>
								)}
							</>
						) : (
							<div className="flex-1 flex flex-col items-center justify-center gap-3 text-center">
								<Cloud className="size-10 text-text-tertiary/40" />
								<div className="text-text-tertiary text-sm">
									Deploy controls will appear once your project session is active.
								</div>
							</div>
						)}
					</div>
				</div>
			</div>

			{/* Bottom navigation */}
			<nav className="shrink-0 border-t border-border-primary bg-bg-2 flex phone-builder-nav">
				<NavTab
					icon={MessageSquare}
					label="Chat"
					active={activeTab === 'chat'}
					onClick={() => setActiveTab('chat')}
				/>
				<NavTab
					icon={Eye}
					label="Preview"
					active={activeTab === 'preview'}
					onClick={() => setActiveTab('preview')}
					badge={previewUrl ? undefined : undefined}
				/>
				<NavTab
					icon={FolderOpen}
					label="Files"
					active={activeTab === 'files'}
					onClick={() => setActiveTab('files')}
					badge={totalFiles > 0 ? totalFiles : undefined}
				/>
				<NavTab
					icon={Cloud}
					label="Deploy"
					active={activeTab === 'deploy'}
					onClick={() => setActiveTab('deploy')}
					badge={cloudflareDeploymentUrl ? undefined : undefined}
				/>
			</nav>
		</div>
	);
}
