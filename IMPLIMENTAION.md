# SiteWatch – Phase 2: AI Report Generation & Intelligent Insights

## Overview

The core SiteWatch platform is now complete and functioning as expected. The application successfully scans websites and detects issues related to UI, responsiveness, accessibility, performance, SEO, and content quality. Reports are currently generated using deterministic logic and predefined templates.

The objective of this phase is to introduce Artificial Intelligence to transform technical scan results into clear, actionable, and business-friendly reports. The AI layer should help users understand what the issue is, why it matters, and how to fix it without requiring technical knowledge.

This phase should be designed with scalability in mind so that multiple AI providers (OpenAI, Anthropic, Gemini, Groq, Ollama, etc.) can be integrated in the future without changing the core application architecture.

---

# Objectives

## Primary Goal

Implement an AI-powered reporting system that converts website scan results into readable, intelligent, and actionable insights.

---

# Functional Requirements

## 1. AI Provider Architecture

Create a provider abstraction layer that supports multiple LLM providers.

Requirements:

- Provider interface
- API key management
- Model selection
- Error handling
- Timeout handling
- Retry mechanism
- Future provider support

Supported providers (future):

- OpenAI
- Anthropic Claude
- Google Gemini
- Groq
- Ollama
- Azure OpenAI

---

## 2. AI Report Generation

Generate a report from scan results.

The AI should receive:

- Scan metadata
- Website URL
- Issue list
- Screenshots
- Performance metrics
- Accessibility results
- SEO results
- Responsive testing results

Expected output:

- Executive Summary
- Overall Health Score explanation
- Priority Issues
- Recommendations
- Business Impact

---

## 3. Human Readable Issue Explanation

Current output:

> Button overlaps image on 375px viewport.

Expected AI output:

### Problem

The primary call-to-action button overlaps the hero image on mobile devices, making it difficult for visitors to interact with the page.

### Why It Matters

Visitors using mobile devices may struggle to navigate the page, resulting in a poor first impression and reduced conversions.

### Recommendation

Increase the spacing between the hero image and button or adjust the responsive layout below 768px.

---

## 4. Severity Classification

AI should classify issues into:

- Critical
- High
- Medium
- Low
- Informational

Severity should be based on:

- User experience
- Accessibility impact
- SEO impact
- Business impact
- Performance impact

---

## 5. Issue Prioritization

Instead of showing a long list of issues, AI should prioritize them.

Example:

### Fix Immediately

- Navigation broken
- Checkout button hidden
- Accessibility violations

### Fix Soon

- Image optimization
- Font loading
- Minor layout shifts

### Improvements

- Color consistency
- Padding
- Typography

---

## 6. Recommendation Engine

Every issue should include:

- What happened
- Why it happened (if known)
- Business impact
- Suggested solution
- Estimated priority

---

## 7. Executive Summary

Generate a concise summary for stakeholders.

Example:

> SiteWatch analyzed 142 website checks and detected 17 issues. Three are considered critical because they directly impact user navigation and mobile usability. Addressing these issues is expected to significantly improve user experience and reduce friction during customer interactions.

This summary should be understandable by product owners, clients, designers, and developers.

---

## 8. Screenshot Context

When screenshots are available, AI should reference them in explanations.

Example:

> As shown in Screenshot 3, the navigation menu extends beyond the viewport on smaller devices.

---

## 9. Group Similar Issues

Instead of reporting duplicate issues individually, AI should consolidate them.

Example:

Instead of:

- Button spacing issue
- Button spacing issue
- Button spacing issue

Generate:

> Multiple buttons across the website have inconsistent spacing on mobile layouts.

---

## 10. AI Configuration

Allow users to configure:

- AI Provider
- API Key
- Model
- Temperature
- Maximum Tokens
- Enable/Disable AI
- Prompt Templates (future)

---

# Non-Functional Requirements

The AI implementation should:

- Be modular
- Be provider-independent
- Handle failures gracefully
- Never block the scanning process
- Return deterministic reports if AI is unavailable
- Log errors appropriately
- Support future streaming responses

---

# Technical Architecture

Suggested flow:

Website Scan

↓

Issue Detection

↓

Structured JSON Results

↓

Prompt Builder

↓

AI Provider

↓

AI Response

↓

Validation

↓

Report Formatter

↓

User Interface

---

# Deliverables

- AI Provider Interface
- Prompt Builder
- AI Report Generator
- Executive Summary Generator
- Severity Classification
- Recommendation Generator
- Business Impact Analysis
- Screenshot Context Integration
- Issue Grouping
- AI Settings Page
- Error Handling
- Logging
- Provider Switching

---

# Testing Requirements

## Unit Testing

Verify:

- Prompt generation
- Provider selection
- Response parsing
- Error handling
- Retry mechanism
- Severity mapping

Expected Result:

All modules should function independently.

---

## Integration Testing

Verify:

- Scan results correctly reach AI
- AI responses are parsed correctly
- Reports render correctly
- Provider switching works
- API keys load correctly

Expected Result:

End-to-end AI report generation succeeds.

---

## Functional Testing

Test scenarios:

### Scenario 1

Website with no issues.

Expected:

AI generates a positive summary.

---

### Scenario 2

Website with many issues.

Expected:

AI prioritizes issues correctly.

---

### Scenario 3

Invalid API Key.

Expected:

Graceful fallback to deterministic reports.

---

### Scenario 4

Provider timeout.

Expected:

Retry once and fall back if needed.

---

### Scenario 5

Malformed AI response.

Expected:

Validate response, discard invalid sections, and display a safe fallback report.

---

## Performance Testing

Measure:

- AI response time
- Total report generation time
- Prompt size
- Token usage
- Cost estimation

Target:

- Average AI response < 10 seconds
- Report generation remains responsive for users

---

## UI Testing

Verify:

- Executive summary displays correctly
- Severity badges render correctly
- Issue grouping is readable
- Recommendation cards are consistent
- AI-generated text is formatted properly
- Long reports remain easy to navigate

---

## User Acceptance Testing (UAT)

The feature is considered complete when:

- Reports are understandable by non-technical users.
- Recommendations are practical and actionable.
- Issue priorities make sense.
- Executive summaries accurately reflect scan results.
- AI failures never stop the application from generating a report.
- Switching AI providers requires minimal configuration.
- The application remains stable under normal usage.

---

# Acceptance Criteria

- AI successfully converts scan results into readable reports.
- Reports include summaries, severity, business impact, and recommendations.
- Duplicate issues are grouped intelligently.
- AI configuration is fully functional.
- Deterministic reporting remains available as a fallback.
- The scanning workflow continues even if AI is unavailable.
- The architecture supports adding new AI providers with minimal changes.

---

# Future Enhancements

These items are intentionally out of scope for this phase:

- AI-powered visual reasoning
- Screenshot object detection
- Automatic code fix generation
- Accessibility remediation suggestions
- Conversational AI assistant
- Historical trend analysis
- AI-generated Jira/Basecamp tasks
- Team-specific report customization
- Multi-language AI reports
- Continuous learning from user feedback

---

# Phase Outcome

At the end of this phase, SiteWatch will evolve from a deterministic website QA scanner into an AI-assisted quality assurance platform capable of producing intelligent, prioritized, and business-friendly reports that help both technical and non-technical users quickly understand website issues and take action.
