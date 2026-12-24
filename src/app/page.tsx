"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import Editor from "@monaco-editor/react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Send,
  FileEdit,
  MessageSquare,
  Play,
  Eye,
  Code,
  AlertCircle,
  ChevronDown,
  ChevronRight,
  Info,
  Tag as TagIcon,
  Calendar,
  Folder,
  ThumbsUp,
  ThumbsDown,
  Heart,
  ExternalLink,
  Star
} from "lucide-react";
import { sendGAEvent } from '@next/third-parties/google';
import { joplin, createNoteWithTemplate } from "../../fake-joplin";
import manifest from "../../templates-plugin/manifest.json";
import styles from "./page.module.css";

interface Message {
  role: "ai" | "user" | "system";
  content: string | React.ReactNode;
  llm?: {
    provider: string;
    model: string;
  };
  feedback?: "up" | "down";
}

export default function Home() {
  const [editor1Content, setEditor1Content] = useState<string | undefined>(
    `<!-- \n  Templates Plugin: v${manifest.version}\n  Documentation: https://github.com/joplin/plugin-templates\n-->\n\n# Template Editor\n\nStart typing your Joplin template here...`
  );
  const [editor2Content, setEditor2Content] = useState<string | undefined>(
    "# Preview\n\nClick 'Try it out' to see a new note created from your template."
  );
  const [lastCreatedNote, setLastCreatedNote] = useState<any>(null);
  const [isMetadataExpanded, setIsMetadataExpanded] = useState(false);
  const [previewMode, setPreviewMode] = useState<"source" | "rendered">("source");
  const [chatInput, setChatInput] = useState("");
  const [error, setError] = useState<string | null>(null);

  const initialMessages: Message[] = [
    {
      role: "ai",
      content: "Hello! I'm Albus. How can I help you with your Joplin templates today?"
    },
    {
      role: "system",
      content: (
        <div className={styles.sponsorshipMessage}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
            <Heart size={14} fill="#e11d48" color="#e11d48" />
            <strong>Support Albus & Templates Plugin</strong>
          </div>
          <p style={{ fontSize: '13px', lineHeight: '1.5', marginBottom: '12px' }}>
            This assistant and the templates-plugin are built by <a 
              href="https://x.com/nishantwrp" 
              target="_blank" 
              rel="noopener"
              onClick={() => sendGAEvent('event', 'author_link_clicked', { platform: 'x' })}
            >Nishant Mittal</a>.
            Your support helps cover LLM costs and future development!
          </p>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <a 
              href="https://github.com/sponsors/nishantwrp" 
              target="_blank" 
              rel="noopener" 
              className={styles.supportLink}
              onClick={() => sendGAEvent('event', 'sponsorship_link_clicked', { platform: 'github_sponsors' })}
            >
              GitHub Sponsors <ExternalLink size={12} />
            </a>
            <a 
              href="https://buymeacoffee.com/nishantwrp" 
              target="_blank" 
              rel="noopener" 
              className={styles.supportLink}
              onClick={() => sendGAEvent('event', 'sponsorship_link_clicked', { platform: 'buy_me_a_coffee' })}
            >
              Buy Me a Coffee <ExternalLink size={12} />
            </a>
          </div>
        </div>
      )
    },
  ];

  const [messages, setMessages] = useState<Message[]>(initialMessages);
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [isChatLoading, setIsChatLoading] = useState(false);

  // Demo Modal State
  const [isDemoModalOpen, setIsDemoModalOpen] = useState(false);
  const [dontShowDemoAgain, setDontShowDemoAgain] = useState(false);
  const [starCount, setStarCount] = useState<number | null>(null);

  // Fetch star count
  useEffect(() => {
    fetch("https://api.github.com/repos/nishantwrp/joplin-templates-assistant")
      .then(res => res.json())
      .then(data => {
        if (data && typeof data.stargazers_count === "number") {
          setStarCount(data.stargazers_count);
        }
      })
      .catch(err => console.error("Error fetching star count:", err));
  }, []);

  // Dialog State
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [dialogHtml, setDialogHtml] = useState("");
  const dialogResolverRef = useRef<((value: any) => void) | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const dialogBodyRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const chatHistoryRef = useRef<HTMLDivElement>(null);
  const copyTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const videoPlayedRef = useRef(false);
  const videoRef = useRef<HTMLIFrameElement>(null);

  // Track latest editor content via ref to avoid stale closures in handleTryItOut
  const editor1ContentRef = useRef(editor1Content);
  useEffect(() => {
    editor1ContentRef.current = editor1Content;
  }, [editor1Content]);

  // Initialize plugin, detect system theme and check for demo modal
  useEffect(() => {
    const darkModeMediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    setIsDarkMode(darkModeMediaQuery.matches);

    const themeListener = (e: MediaQueryListEvent) => setIsDarkMode(e.matches);
    darkModeMediaQuery.addEventListener('change', themeListener);

    const initPlugin = async () => {
      try {
        (window as any).joplin = joplin;
        console.log("Loading plugin...");
        require("../../templates-plugin/index.js");
        console.log("Plugin loaded successfully");
      } catch (error) {
        console.error("Error loading plugin:", error);
      }
    };

    initPlugin();

    // Check if user has opted out of demo video
    const hideDemo = localStorage.getItem("hide-demo-video");
    if (!hideDemo) {
      setIsDemoModalOpen(true);
    }

    return () => darkModeMediaQuery.removeEventListener('change', themeListener);
  }, []);

  // Auto-scroll chat to bottom
  useEffect(() => {
    if (chatHistoryRef.current) {
      chatHistoryRef.current.scrollTop = chatHistoryRef.current.scrollHeight;
    }
  }, [messages, isChatLoading]);

  const handleCloseDemoModal = useCallback(() => {
    if (dontShowDemoAgain) {
      localStorage.setItem("hide-demo-video", "true");
    }
    setIsDemoModalOpen(false);
    videoPlayedRef.current = false;
  }, [dontShowDemoAgain]);

  // Track demo modal display
  useEffect(() => {
    if (isDemoModalOpen) {
      sendGAEvent('event', 'watch_demo_shown', {
        event_category: 'engagement',
        event_label: 'Demo Modal'
      });
    }
  }, [isDemoModalOpen]);

  // Track YouTube video playback (requires enablejsapi=1)
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!event.origin.includes("youtube.com")) return;
      
      let data;
      try {
        data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
      } catch (e) {
        return;
      }

      // Check for both onStateChange and infoDelivery (common with manual postMessage)
      let playerState = -1;
      if (data.event === "onStateChange") {
        playerState = data.info;
      } else if (data.event === "infoDelivery" && data.info && data.info.playerState !== undefined) {
        playerState = data.info.playerState;
      }

      // YouTube Player API: playerState 1 is playing
      if (playerState === 1 && !videoPlayedRef.current) {
        sendGAEvent('event', 'demo_video_played', {
          event_category: 'engagement',
          event_label: 'Demo Video'
        });
        videoPlayedRef.current = true;
      }
    };
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, []);

  const onIframeLoad = () => {
    if (videoRef.current?.contentWindow) {
      videoRef.current.contentWindow.postMessage(
        JSON.stringify({ event: "listening", id: 1 }),
        "*"
      );
    }
  };

  const handleEditorMount = (editor: any) => {
    // Track template copy events using DOM event since Monaco doesn't have onDidCopy
    const domNode = editor.getDomNode();
    if (!domNode) return;

    domNode.addEventListener('copy', () => {
      if (copyTimeoutRef.current) {
        clearTimeout(copyTimeoutRef.current);
      }

      copyTimeoutRef.current = setTimeout(() => {
        const selection = editor.getSelection();
        const model = editor.getModel();
        if (!selection || !model) return;

        const copiedText = model.getValueInRange(selection);
        const fullText = model.getValue();
        if (!fullText || !copiedText) return;
        
        const ratio = copiedText.length / fullText.length;
        let amount: 'low' | 'medium' | 'high' = 'low';
        
        if (ratio > 0.6) {
          amount = 'high';
        } else if (ratio > 0.25) {
          amount = 'medium';
        }
        
        sendGAEvent('event', 'template_copied', {
          event_category: 'engagement',
          event_label: 'Template Editor',
          copy_amount: amount,
          copy_percentage: Math.round(ratio * 100)
        });
        
        copyTimeoutRef.current = null;
      }, 500); // 500ms debounce
    });
  };

  const handleSendMessage = async () => {
    if (!chatInput.trim() || isChatLoading) return;

    const userPrompt = chatInput;
    setMessages((prev) => [...prev, { role: "user", content: userPrompt }]);
    setChatInput("");
    setIsChatLoading(true);

    sendGAEvent('event', 'chat_message_sent', {
      event_category: 'engagement',
      event_label: 'AI Chat'
    });

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: userPrompt,
          currentTemplate: editor1ContentRef.current
        }),
      });

      const data = await response.json();

      if (data.error) {
        setMessages((prev) => [
          ...prev,
          { role: "ai", content: "Error: " + data.error },
        ]);
      } else {
        sendGAEvent('event', 'chat_response_received', {
          event_category: 'engagement',
          event_label: 'AI Chat',
          llm_provider: data.llm?.provider,
          llm_model: data.llm?.model
        });

        setMessages((prev) => [
          ...prev,
          {
            role: "ai",
            content: data.response,
            llm: data.llm
          },
        ]);

        if (data.updateTemplate && data.suggestedTemplate) {
          setEditor1Content(data.suggestedTemplate);
          sendGAEvent('event', 'chat_template_updated', {
            event_category: 'engagement',
            event_label: 'AI Chat',
            llm_provider: data.llm?.provider,
            llm_model: data.llm?.model
          });
        } else {
          sendGAEvent('event', 'chat_no_template_update', {
            event_category: 'engagement',
            event_label: 'AI Chat',
            llm_provider: data.llm?.provider,
            llm_model: data.llm?.model
          });
        }
      }
    } catch (error: any) {
      setMessages((prev) => [
        ...prev,
        { role: "ai", content: "Failed to connect to AI assistant." },
      ]);
    } finally {
      setIsChatLoading(false);
    }
  };

  const handleFeedback = (index: number, type: "up" | "down") => {
    const msg = messages[index];
    if (msg.role !== "ai") return;

    setMessages((prev) => {
      const newMessages = [...prev];
      newMessages[index] = { ...msg, feedback: type };
      return newMessages;
    });

    sendGAEvent('event', `chat_feedback_${type}`, {
      event_category: 'engagement',
      event_label: 'AI Feedback',
      llm_provider: msg.llm?.provider || 'unknown',
      llm_model: msg.llm?.model || 'unknown'
    });
  };

  const variableInputsCallback = useCallback((html: string) => {
    sendGAEvent('event', 'variables_dialog_shown', {
      event_category: 'engagement',
      event_label: 'Variable Input'
    });
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setDialogHtml(html);
    setIsDialogOpen(true);
    return new Promise<any>((resolve) => {
      dialogResolverRef.current = resolve;
    });
  }, []);

  const handleDialogClose = useCallback((action: 'ok' | 'cancel') => {
    const resolver = dialogResolverRef.current;
    if (!resolver) return;

    let result: any = { id: 'cancel' };

    if (action === 'ok') {
      const formData: any = {};
      if (formRef.current) {
        const data = new FormData(formRef.current);
        const variables: any = {};
        data.forEach((value, key) => {
          variables[key] = value;
        });
        const formName = formRef.current.name || "variables";
        formData[formName] = variables;
      }
      result = { id: 'ok', formData };
    }

    resolver(result);
    setIsDialogOpen(false);
    setDialogHtml("");
    dialogResolverRef.current = null;
    formRef.current = null;

    const prevFocus = previousFocusRef.current;
    previousFocusRef.current = null;
    if (prevFocus && prevFocus.isConnected) {
      prevFocus.focus();
    }
  }, []);

  // Intercept native submit on injected variables form and focus the first field
  useEffect(() => {
    if (!isDialogOpen || !dialogBodyRef.current) {
      formRef.current = null;
      return;
    }

    const form = dialogBodyRef.current.querySelector('form');
    formRef.current = form;

    const firstField = dialogBodyRef.current.querySelector<HTMLElement>(
      'input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled])'
    );
    firstField?.focus();

    if (!form) return;

    const handleFormSubmit = (e: SubmitEvent) => {
      e.preventDefault();
      handleDialogClose('ok');
    };

    form.addEventListener('submit', handleFormSubmit);
    return () => {
      form.removeEventListener('submit', handleFormSubmit);
    };
  }, [isDialogOpen, dialogHtml, handleDialogClose]);

  // Close active modal on Escape
  useEffect(() => {
    if (!isDialogOpen && !isDemoModalOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || e.defaultPrevented) return;
      e.preventDefault();
      if (isDialogOpen) {
        handleDialogClose('cancel');
      } else if (isDemoModalOpen) {
        handleCloseDemoModal();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isDialogOpen, isDemoModalOpen, handleDialogClose, handleCloseDemoModal]);

  const handleDialogKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;

    const target = e.target as HTMLElement;
    if (target.tagName === 'BUTTON' || target.tagName === 'A') return;
    if (e.metaKey || e.ctrlKey) {
      e.preventDefault();
      handleDialogClose('ok');
      return;
    }
    if (target.tagName !== 'INPUT') return;

    e.preventDefault();
    handleDialogClose('ok');
  };

  const handleTryItOut = async () => {
    setError(null);
    sendGAEvent('event', 'try_it_out_click', {
      event_category: 'engagement',
      event_label: 'Template Execution'
    });

    try {
      const currentContent = editor1ContentRef.current ?? "";
      const note = await createNoteWithTemplate(currentContent, variableInputsCallback);
      if (note) {
        setLastCreatedNote(note);
        setEditor2Content(note.body);
      }
    } catch (err: any) {
      const errorMessage = err.message || "An unknown error occurred during template parsing.";
      setError(errorMessage);
      sendGAEvent('event', 'template_error', {
        event_category: 'error',
        event_label: errorMessage.substring(0, 100)
      });
    }
  };

  const editorTheme = isDarkMode ? "vs-dark" : "light";

  const formatDate = (timestamp?: number) => {
    if (!timestamp) return "Not set";
    return new Date(timestamp).toLocaleString();
  };

  return (
    <div className={styles.container}>
      {/* Demo Video Modal */}
      {isDemoModalOpen && (
        <div className={styles.modalOverlay} onClick={handleCloseDemoModal}>
          <div
            className={`${styles.modalContent} ${styles.videoModalContent}`}
            role="dialog"
            aria-modal="true"
            aria-label="Albus Demo Video"
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.modalHeader}>Albus Demo Video</div>
            <div className={styles.modalBody}>
              <div className={styles.videoContainer}>
                <iframe 
                  ref={videoRef}
                  src={`https://www.youtube.com/embed/VPaXE7Jv6xg?autoplay=1&enablejsapi=1&origin=${typeof window !== 'undefined' ? window.location.origin : ''}`}
                  title="Albus Demo Video"
                  frameBorder="0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                  onLoad={onIframeLoad}
                ></iframe>
              </div>
            </div>
            <div className={styles.modalFooter} style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <label className={styles.dontShowAgain}>
                <input
                  type="checkbox"
                  checked={dontShowDemoAgain}
                  onChange={(e) => setDontShowDemoAgain(e.target.checked)}
                />
                Don&apos;t show again
              </label>
              <button className={styles.tryButton} onClick={handleCloseDemoModal}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Dialog */}
      {isDialogOpen && (
        <div className={styles.modalOverlay} onClick={() => handleDialogClose('cancel')}>
          <div
            className={styles.modalContent}
            role="dialog"
            aria-modal="true"
            aria-label="Template Variables"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={handleDialogKeyDown}
          >
            <div className={styles.modalHeader}>Template Variables</div>
            <div className={styles.modalBody}>
              <div
                ref={dialogBodyRef}
                dangerouslySetInnerHTML={{ __html: dialogHtml }}
              />
            </div>
            <div className={styles.modalFooter}>
              <button type="button" className={styles.cancelButton} onClick={() => handleDialogClose('cancel')}>
                Cancel
              </button>
              <button type="button" className={styles.tryButton} onClick={() => handleDialogClose('ok')}>
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Editor Section */}
      <section className={styles.editorSection}>
        <div className={styles.editorWrapper}>
          <div className={styles.editorHeader}>
            <div className={styles.headerTitle}>
              <FileEdit size={16} />
              <span>Template Editor</span>
            </div>
            <div className={styles.headerActions}>
              <button
                className={styles.githubLink}
                onClick={() => {
                  sendGAEvent('event', 'watch_demo_clicked', {
                    event_category: 'engagement',
                    event_label: 'Demo Video'
                  });
                  setIsDemoModalOpen(true);
                }}
                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
              >
                <Play size={12} fill="currentColor" />
                Watch Demo
              </button>
              <a
                href="https://github.com/nishantwrp/joplin-templates-assistant"
                target="_blank"
                rel="noopener noreferrer"
                className={styles.githubLink}
                onClick={() => sendGAEvent('event', 'star_clicked', {
                  event_category: 'engagement',
                  event_label: 'GitHub Repo'
                })}
              >
                <Star size={14} />
                Star
                {starCount !== null && (
                  <span style={{ 
                    marginLeft: '4px',
                    background: 'var(--button-secondary-hover)',
                    padding: '1px 6px',
                    borderRadius: '4px',
                    fontSize: '11px',
                    border: '1px solid var(--button-secondary-border)'
                  }}>
                    {starCount}
                  </span>
                )}
              </a>
              <button className={styles.tryButton} onClick={handleTryItOut}>
                <Play size={12} fill="currentColor" />
                Try it out
              </button>
            </div>
          </div>
          <div className={styles.editor}>
            <Editor
              height="100%"
              language="markdown"
              theme={editorTheme}
              value={editor1Content}
              onChange={(value) => setEditor1Content(value)}
              onMount={handleEditorMount}
              options={{
                minimap: { enabled: false },
                fontSize: 14,
                wordWrap: "on",
                padding: { top: 16 },
                lineNumbers: "on",
                scrollBeyondLastLine: false,
              }}
            />
          </div>
        </div>
        <div className={styles.editorWrapper}>
          <div className={styles.editorHeader}>
            <div className={styles.headerTitle}>
              <FileEdit size={16} />
              <span>Preview</span>
            </div>
            <div className={styles.headerActions}>
              <div className={styles.toggleGroup}>
                <button
                  className={`${styles.toggleButton} ${previewMode === "source" ? styles.toggleActive : ""}`}
                  onClick={() => setPreviewMode("source")}
                  title="Show Source"
                >
                  <Code size={14} />
                </button>
                <button
                  className={`${styles.toggleButton} ${previewMode === "rendered" ? styles.toggleActive : ""}`}
                  onClick={() => setPreviewMode("rendered")}
                  title="Show Rendered"
                >
                  <Eye size={14} />
                </button>
              </div>
            </div>
          </div>
          <div className={styles.editor}>
            {error ? (
              <div className={styles.errorContainer}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px', fontWeight: 'bold' }}>
                  <AlertCircle size={18} />
                  Template Error
                </div>
                {error}
              </div>
            ) : (
              <>
                {lastCreatedNote && (
                  <div className={styles.metadataSection}>
                    <div
                      className={styles.metadataHeader}
                      onClick={() => setIsMetadataExpanded(!isMetadataExpanded)}
                    >
                      {isMetadataExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      <Info size={14} />
                      <span>Note Metadata</span>
                    </div>
                    {isMetadataExpanded && (
                      <div className={styles.metadataContent}>
                        <div className={styles.metadataItem}>
                          <span className={styles.metadataLabel}>Title</span>
                          <span className={styles.metadataValue}>{lastCreatedNote.title || "Untitled"}</span>
                        </div>
                        <div className={styles.metadataItem}>
                          <span className={styles.metadataLabel}>Notebook</span>
                          <span className={styles.metadataValue}>
                            <Folder size={12} style={{ marginRight: '6px', verticalAlign: 'middle' }} />
                            {lastCreatedNote.folderId || "Default"}
                          </span>
                        </div>
                        <div className={styles.metadataItem}>
                          <span className={styles.metadataLabel}>Tags</span>
                          <div className={styles.tagList}>
                            {lastCreatedNote.tags && lastCreatedNote.tags.length > 0 ? (
                              lastCreatedNote.tags.map((tag: string, i: number) => (
                                <span key={i} className={styles.tag}>
                                  <TagIcon size={10} style={{ marginRight: '4px' }} />
                                  {tag}
                                </span>
                              ))
                            ) : (
                              <span style={{ color: 'var(--text-secondary)', fontStyle: 'italic' }}>No tags</span>
                            )}
                          </div>
                        </div>
                        {lastCreatedNote.todo_due !== undefined && (
                          <div className={styles.metadataItem}>
                            <span className={styles.metadataLabel}>Due</span>
                            <span className={styles.metadataValue}>
                              <Calendar size={12} style={{ marginRight: '6px', verticalAlign: 'middle' }} />
                              {formatDate(lastCreatedNote.todo_due)}
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                  {previewMode === "source" ? (
                    <Editor
                      height="100%"
                      language="markdown"
                      theme={editorTheme}
                      value={editor2Content}
                      options={{
                        readOnly: true,
                        minimap: { enabled: false },
                        fontSize: 14,
                        wordWrap: "on",
                        padding: { top: 16 },
                        lineNumbers: "on",
                        scrollBeyondLastLine: false,
                      }}
                    />
                  ) : (
                    <div className={styles.renderedPreview}>
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {editor2Content || ""}
                      </ReactMarkdown>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Chatbot Section */}
      <section className={styles.chatbotSection}>
        <div className={styles.editorHeader}>
          <div className={styles.headerTitle}>
            <a
              href="https://github.com/albusbot"
              target="_blank"
              rel="noopener noreferrer"
              className={styles.headerLink}
            >
              <img
                src="https://avatars.githubusercontent.com/u/97315592?v=4"
                alt="Albus"
                className={styles.headerAvatar}
              />
              <span>Albus (Joplin Templates Assistant)</span>
            </a>
          </div>
        </div>
        <div className={styles.chatHistory} ref={chatHistoryRef}>
          {messages.map((msg, idx) => (
            <div
              key={idx}
              className={`${styles.chatMessage} ${msg.role === "ai" ? styles.aiMessage :
                msg.role === "user" ? styles.userMessage :
                  styles.aiMessage // System messages also look like AI but with unique styles
                } ${msg.role === "ai" && idx > 1 ? styles.aiMessageWithFeedback : ""}`}
            >
              {msg.content}
              {msg.role === "ai" && idx > 1 && (
                <div className={styles.feedbackButtons}>
                  <button
                    className={`${styles.feedbackButton} ${msg.feedback === "up" ? styles.feedbackButtonActive : ""}`}
                    onClick={() => handleFeedback(idx, "up")}
                    title="Helpful"
                  >
                    <ThumbsUp size={12} fill={msg.feedback === "up" ? "currentColor" : "none"} />
                  </button>
                  <button
                    className={`${styles.feedbackButton} ${msg.feedback === "down" ? styles.feedbackButtonActive : ""}`}
                    onClick={() => handleFeedback(idx, "down")}
                    title="Not helpful"
                  >
                    <ThumbsDown size={12} fill={msg.feedback === "down" ? "currentColor" : "none"} />
                  </button>
                </div>
              )}
            </div>
          ))}
          {isChatLoading && (
            <div className={styles.loadingDots}>
              <span></span>
              <span></span>
              <span></span>
            </div>
          )}
        </div>
        <div className={styles.inputArea}>
          <textarea
            className={styles.chatInput}
            placeholder={isChatLoading ? "Thinking..." : "Ask Albus for help with templates..."}
            rows={1}
            value={chatInput}
            disabled={isChatLoading}
            onChange={(e) => setChatInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSendMessage();
              }
            }}
          />
          <button
            className={styles.sendButton}
            onClick={handleSendMessage}
            disabled={isChatLoading || !chatInput.trim()}
          >
            <Send size={18} />
          </button>
        </div>
      </section>
    </div>
  );
}
