

# PDF MASTER · M12 release candidate

This ZIP contains the source, Windows startup scripts, test fixtures, automation checks and the optional HTTPS deployment. The local installation has 50 tools across ten active modules. The browser-only deployment offers 45 tools.

## Run on Windows without Docker

Use Node 24, Python 3.11 and a recent Chrome or Edge browser. Save the ZIP in Downloads. Stop the previous web server with Ctrl+C. Use the same browser profile and `http://127.0.0.1:5173` as M11 to access the templates already saved there.

```powershell
$projects = Join-Path $env:USERPROFILE 'Projects'
New-Item -ItemType Directory -Force -Path $projects | Out-Null
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\PDF-MASTER-1000X-M12.zip" -DestinationPath $projects
Set-Location "$projects\PDF-MASTER-1000X-M12"
code .
.\Setup.cmd
.\Start.cmd
```

Wait for setup to finish successfully before starting. The setup script creates a local virtual environment, installs backend requirements, runs API tests and builds the frontend with the lockfile. Internet access is required for installation. On subsequent launches open `Start.cmd` in the project folder. The same terminal serves the frontend and FastAPI at [127.0.0.1:5173](http://127.0.0.1:5173). Press Ctrl+C to stop. Keep Ollama running if you plan to use the AI tools. Existing models are reusable.

Equivalent manual setup from the extracted project root:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r .\backend\requirements.txt
.\.venv\Scripts\python.exe -m unittest discover -s .\backend\tests -v
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run build
.\.venv\Scripts\python.exe -m uvicorn backend.local:app --host 127.0.0.1 --port 5173 --no-access-log
```

## M12 checklist

| Check | Action | Expected |
| --- | --- | --- |
| Startup | Open [Connection check](http://127.0.0.1:5173/connection) and [All tools](http://127.0.0.1:5173/tools). | Connected and 40 tools. |
| Workflow | Save a named template in [Workflows](http://127.0.0.1:5173/workflows), then run it on `tests\fixtures\preview-sample.pdf`. | The PDF downloads. Refreshing a direct tool link works. |
| Export | In [Settings](http://127.0.0.1:5173/settings), choose Export backup. | A JSON file includes the current theme, favorite module IDs and saved workflows. Keep it private because it includes saved watermark text. |
| Restore | Open the same Settings URL in a private window. Choose the JSON, review counts and restore. | Your template appears in the new window. Repeat the restore to confirm the template stays unique. Existing names take priority. |
| Restart | Stop with Ctrl+C. Run Start.cmd again. | Your original browser profile still has its templates. |
| Optional server | Follow [the deployment runbook](deploy/README.md). | Compose starts the read-only API and Nginx. The HTTPS check verifies a workflow and its downloaded PDF. |

**Backup boundary.** Exports are plain JSON, up to 8 MiB. They exclude PDFs, downloads, passwords and chat history. Each browser origin has separate storage. Back up before changing domains, ports, browser profiles or HTTP/HTTPS. No server database is involved.

**Deployment.** Windows uses a loopback HTTP server for one user. The optional self-hosting profile uses TLS, two restricted containers and a separate read-only catalog. It removes the five local AI tools so the hosted server has no AI processing route. Certificate installation, renewal, test commands, rollback and cost estimates are in [deploy/README.md](deploy/README.md). The GitHub Actions checks run after the source is pushed to a repository with Actions enabled. This source package does not publish a website.

**Scope.** M12 closes the original sequence of milestones for this 40-tool release candidate. The broader 150+ tool catalog, user accounts, persistent cloud files, public processing workers, extensions and full accessibility certification remain future work.

Reply **M12 passed** after verifying your installation.

## Earlier milestone checks

The earlier checklists include optional tests using separate development servers. Keep the compiled server running when you use the one-terminal Windows profile.

## M11 test checklist

Choose files from `tests\fixtures`. Use the arrows to move a step or the bin to remove it. Use **Next operation** and **Add step** to append a step. Each step receives the previous step’s PDF, including any changes to page count and page order. **Process another** clears the files and keeps your steps.

| Check | Try it | Expected result |
| --- | --- | --- |
| Chain and export | Choose `preview-sample.pdf` and `appendix.pdf`. Keep the default compression and page numbering. Add **Add a watermark** and enter REVIEW. Click **Run workflow**. | Two completed PDFs. Each has its own numbering and REVIEW. Preview either file and download both as a ZIP. |
| Reuse | Enter a template name such as Review copy, save it and refresh. Select it from **Saved templates** and click **Load template**. | The three steps, their order and REVIEW return. The input queue is empty. |
| Order | Start with compression and numbering, set the starting number to 7 and append **Extract pages** with page 2. Run on `preview-sample.pdf`. Move extraction above numbering and rerun. | The single output page first shows 8, then 7. |
| OCR | On a fresh page remove numbering, add **Create a searchable PDF**, move it above compression and append a watermark. Run on `invoice-scan.pdf`. | The stamped PDF opens with searchable 4827 and 7319. Run OCR before adding visible text because OCR skips pages with embedded text. |
| Recovery | Extract page 2 from `preview-sample.pdf` and `appendix.pdf` together. Change the selection to 1 and rerun. | The first run identifies the failed step for the one-page appendix. Only the valid result is downloadable. Both files succeed on retry. |
| Cancel | Cancel a running workflow and retry. | The inputs and steps remain available. Partial results are discarded. |

**Steps and limits.** Choose 1–8 steps from English OCR, compression, watermarking, page numbers, rotation, reversal and extraction. Repeating a step is supported. Each run accepts up to 12 PDFs, 30 MiB of input and 500 input pages in total. OCR accepts 12 selected pages per step. Each file has three minutes, with eight minutes overall. Outputs are capped at 30 MiB each and 64 MiB combined. Download finished files before changing the queue or settings.

**Privacy.** Workers and the browser process files locally. Saving a template writes its name, operation IDs and settings, including watermark text, to local storage for this site and browser profile. Use the same URL and profile when returning. Blocking storage still allows one-off workflows. Use **Delete template** to remove a saved copy. Clearing site data also removes templates.

**Code.** The workflow manifest lives in `frontend/modules/tools/manifests/automation/`. The builder, template validation and pipeline execution live in `frontend/modules/workflows/`. M10 provides queue handling and ZIP export. The versioned API describes the tool at `GET /api/v1/pdf/workflows`.



## Batch processing from M10

Open [Batch](http://127.0.0.1:5173/batch) in Chrome or Edge. The four batch operations also appear in [All tools](http://127.0.0.1:5173/tools). Keep the local web server running. Batch processing stays in the browser.

## M10 test checklist

Choose files from `tests\fixtures`. Use **Run batch** after each change. Download your results before changing the queue, settings or operation.

| Check | Try it | Expected result |
| --- | --- | --- |
| Rotate | Choose `preview-sample.pdf` and `appendix.pdf`. Leave pages at all and rotation at 90. | Two independent PDFs with three and one pages. Each page rotates clockwise. Use Preview file to inspect either result, then download the ZIP. |
| Range error and retry | Enter page 2 using the same inputs. Then restore all and rerun. | Only the three-page file succeeds on the first run. The second run produces both PDFs. |
| Mixed inputs | Add `password-sample.pdf` to both original inputs. | The locked file has a reason in the report. The ZIP contains the two readable results. Remove the locked file to continue. |
| Watermark | Choose Batch watermark and enter REVIEW. | Both PDFs show your label on every selected page. |
| Numbering | Choose Batch page numbers with start 7. | The first page of each document reads 7. |
| Compression | Select Process another. Choose Batch compress and add `repack-sample.pdf` and `appendix.pdf`. | The 30-page sample shrinks. Each output is at most as large as its original. |
| Cancel and restart | Add several files, start a batch and click Cancel while active. | The queue remains ready for another run. Process another clears the queue after completion. |

**Processing and limits.** Batch runs sequentially in disposable browser workers. Each queue accepts up to 12 files, 30 MiB combined and 500 pages. The page budget is consumed in queue order after successful document inspection. A page-range error still counts toward that budget. A file over the remaining budget is skipped. Each file gets up to 30 seconds. A batch has an eight-minute deadline and a 64 MiB total output limit. Cancel discards the active run. Rerunning processes the current queue from the beginning.

**Downloads.** The queue number prefixes each sanitized output name so duplicate input names remain distinct. Per-file errors stay visible in the report. If all items fail, correct the settings or remove invalid files and run again. Save the originals when working with signed documents because rewriting them can invalidate signatures. Compression keeps the original bytes if repacking cannot reduce the size.


## Optional local AI and development servers

Use the following steps for the earlier AI tools or the full API and browser tests. Existing Ollama installations can reuse the models from M9.

Install and start Ollama from its [Windows download page](https://ollama.com/download/windows). Open a fresh PowerShell terminal after installation. Pull these two local models once.

```powershell
ollama pull qwen2.5:1.5b
ollama pull all-minilm
ollama list
```

If Ollama is installed and the CLI cannot connect, launch Ollama from the Windows Start menu. Its local API should respond to `Invoke-RestMethod 'http://127.0.0.1:11434/api/tags'`.

The compiled Windows profile already includes FastAPI. For frontend development with live reload, first stop the compiled server on 5173. Then run both development terminals below.

**Terminal 1 · FastAPI**. Python 3.11 or newer is required. Use the virtual environment's executable directly.

```powershell
Set-Location "$env:USERPROFILE\Projects\PDF-MASTER-1000X-M12"
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r .\backend\requirements.txt
.\.venv\Scripts\python.exe -m unittest discover -s .\backend\tests -v
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --no-access-log
```

**Terminal 2 · Frontend**

```powershell
Set-Location "$env:USERPROFILE\Projects\PDF-MASTER-1000X-M12\frontend"
npm.cmd ci
npm.cmd run build
npm.cmd run dev
```

Open [AI Workspace](http://127.0.0.1:5173/ai) and select **Check local models**. Expect **Both local models are ready.** The [tool catalog](http://127.0.0.1:5173/tools) lists 40 tools. The 35 browser tools work with FastAPI and Ollama stopped.

## M9 acceptance checklist

Choose `tests\fixtures\lab-guide.pdf` from the project folder. Page 1 covers the library. Page 2 gives the lab schedule and safety requirement. Use **Run local AI** after choosing a mode. The first generation can take longer while the model loads.

| Check | Try it | Expected result |
| --- | --- | --- |
| Chat and citation | Select pages `1-2`. Ask “What time does the engineering lab open on Monday?” | The answer gives **9 AM**. Click **View source · page 2**. The original page opens with a highlighted passage, and the exact quote appears above it. |
| Follow-up | Keep the same file and page selection. Ask “What must I wear there?” | The answer refers to safety goggles. Expand **Recent questions** to review the exchange. |
| Summary | Switch to **Summarize**, select page `2`. | Review the main facts against their page citations. |
| Flashcards | Switch to **Generate flashcards**. | Reveal the answer and open the source. |
| MCQs | Switch to **Create MCQs**. | Pick one of four options. The app shows the answer and the supporting passage. |
| Translation | Switch to **Translate**, select Spanish or Kannada, and run page `2`. | The result contains translated text and links back to the original-language passage. Check names, numbers and wording against the source. |
| Export and reset | Select **Download file**, then **Process another**. | The UTF-8 TXT contains the output, page references and quotes. The tool is ready for a new PDF. |
| Scan and cancellation | Open `invoice-scan.pdf`. Separately, start a generation on the lab guide and select **Cancel**. | A scan without readable text directs you to M8 OCR. Cancellation frees the UI for a retry. |

## How processing works

- PDF.js reads the selected pages in the browser. Clicking **Run local AI** sends the extracted text, page numbers, task settings and, for a follow-up, a short previous exchange to FastAPI on loopback. The original PDF file and filename stay in the browser. The server calls a fixed local Ollama endpoint. The app does not send documents to a hosted AI service.
- Chat uses MiniLM embeddings and cosine search in a fresh in-memory Qdrant collection for each question. The collection closes after retrieval. Summary and study modes work through every selected page in small groups. Translation processes each selected passage in order. A citation proves that the quoted text occurs in the PDF. Compare it with the answer when accuracy matters. Highlight placement within an individual PDF text run is approximate, particularly for complex scripts.
- The API verifies model-supplied quotes before returning results. Translation attaches its complete original passage directly. The browser independently checks the text at each citation offset. A failed citation gets one generation retry. If it still fails, the UI reports the issue. Generated claims, teaching material and translations can still contain mistakes.
- Up to eight selected pages and 16,000 extracted characters per job. Each PDF may be up to 30 MiB and 500 pages. Choose smaller selections for slow CPUs. The local API admits two active jobs and gives each up to 7½ minutes. Processing limits apply per run. There is no daily quota.
- Job state is in memory in one Uvicorn process. The browser asks the API to clear completed or canceled jobs. Otherwise a completed record expires after two minutes, or earlier under pressure. Keep the default single worker. The server validates request size and loopback host/origin. This milestone targets one user's PC. Public multi-user deployment needs authentication and job ownership.
- Ollama runs inference on your computer. The initial weights are about 1.03 GB in total, plus the runtime and its working memory. The project ZIP ships application code. The installer and separate model downloads carry their own licenses. Model details and notices are available through `ollama show --license qwen2.5:1.5b` and `ollama show --license all-minilm`. [Ollama on Windows](https://docs.ollama.com/windows) · [Qwen model](https://ollama.com/library/qwen2.5:1.5b) · [Embedding model](https://ollama.com/library/all-minilm) · [Qdrant local mode](https://github.com/qdrant/qdrant-client#local-mode)



## OCR and Image Studio checks from M8

Open **http://127.0.0.1:5173/tools**. Select a tool, choose the file from `tests\fixtures`, then click **Process files** and **Download file**. Leave FastAPI stopped while testing local processing.

| Tool | Input and settings | What to check |
| --- | --- | --- |
| Recognize scanned text | `invoice-scan.pdf`, pages `2,1` | The downloaded TXT contains “Delivery record 7319” before “Library invoice 4827”. A form-feed separates the pages. |
| Create a searchable PDF | Same PDF, pages `all` | Open the download in Edge or Chrome and press Ctrl+F. Find 4827 on page 1 and 7319 on page 2. The visible scan is preserved. |
| Read text from an image | `invoice-scan.png` | Preview and download contain “Library invoice 4827” and “Payment received in full.” |
| Crop an image | Same PNG, default settings | The top-left quarter is 600 × 200 pixels. Setting Left to 80 with Width 50 shows a crop error. |
| Resize an image | Same PNG, width 600 | The exported image measures 600 × 200 pixels and contains the whole image. |
| Rotate an image | Same PNG, 90° clockwise | The result is 400 × 1200 pixels with the text rotated. |

For a retry check, cancel during OCR and click **Process files** again. Use **Process another** to start with a different file.

**OCR scope.** This release includes printed English. Keep the original and review names and numbers against the scan. Text export reads the entire visible page, including scans mixed with existing text. Searchable PDF export adds a text-only layer in place and keeps all pages in their original order. It skips any selected page that already has readable embedded text to avoid duplicates, including pages with a digital header over scanned content. The result identifies skipped and blank pages. OCR does not reconstruct tables or form fields.

**Local resources.** Installation downloads version-locked npm dependencies. The web server serves the English model, worker and WebAssembly from your PC when you first run OCR. Keep it running. Each PDF OCR job supports up to 12 selected pages of a PDF of up to 500 pages and 30 MiB. Pages render one at a time at up to 200 DPI with a six-megapixel bitmap budget. The shared two-minute deadline also applies. Run smaller selections on slower PCs. OCR uses your CPU and memory, with no paid API or per-day quota. Model and engine notices are under `frontend/public/licenses/`.

**Image formats.** Input and output support PNG and JPEG. PNG preserves transparency. JPEG uses a white background for transparent regions. Resize preserves proportions. Image processing accepts up to 20 megapixels and 12,000 pixels per side.

## Editing and security checks from M7

Open **http://127.0.0.1:5173/editor**, or choose **Editor** in the top navigation. The same editor is available under **All tools → Edit → Annotate a PDF**. Use `tests\fixtures\preview-sample.pdf` for these checks.

| Check | Action | Expected result |
| --- | --- | --- |
| Mark a page | Select page 2, choose Highlight, click the page and select **Add mark**. Choose Label, enter REVIEWED, set Left to 15 and Top to 25, then add it. | Both marks are listed for page 2. Open the downloaded PDF and check the label and translucent highlight. Pages 1 and 3 retain their appearance. |
| Revise the mark list | Remove a mark and process again. Then replace the PDF or choose **Process another**. | The next download contains the revised marks. A new file starts with an empty list. |
| Protect | Under Security choose **Protect with a password**. Enter and confirm a new opening passphrase. | Both the in-app preview and the downloaded PDF ask for the password. An incorrect password fails. The correct one opens all three pages. |
| Unlock | Choose **Unlock with a password**, select the protected download, enter the existing password and process. | The downloaded copy opens without a password. An incorrect password produces an error and leaves the source ready for a retry. |
| Inspect metadata | Choose **Inspect metadata** and select the original sample. | The JSON report gives three pages and the title “Local preview sample”. |
| Verify local use | In the two-terminal development setup, stop FastAPI and leave Vite running. Repeat an M7 tool and download its result. | The operation completes locally. |

An additional protected sample is bundled at `tests\fixtures\password-sample.pdf`. Its test password is `preview-demo`.

- **Editing.** Labels and rectangular highlights are added as permanent PDF page content. Position the upper-left corner using a pointer or percentage fields. Each mark occupies up to 28% of the visible page width and 6% of its height. Text labels support up to 80 Western European characters. A job supports up to 100 marks. The dotted box shows the draft placement. Add the mark to the list before processing. Source text remains readable beneath highlights. Use a dedicated redaction operation to remove confidential text.
- **Passwords.** The protection tool uses qpdf AES-256 with a random owner credential and a user-chosen opening password. The input, passwords and worker files stay in tab memory. The app clears password fields after success, and cancels workers on navigation or timeout. Choose a passphrase of at least eight characters and at most 127 UTF-8 bytes. Keep the password and original separately. Rewriting a signed PDF can invalidate its signature.
- **Properties.** The report covers common document information fields and page count. Missing or unreadable fields appear as null. The report does not remove metadata or audit every embedded object.
- **Limits.** M7 allows one input of up to 30 MiB and up to 500 pages. For encrypted inputs the page limit is checked after the password is supplied. The security worker checks the encryption state, page count and PDF structure before releasing the download.
- **Cost and licensing.** The qpdf runtime loads from the local server on demand. It adds about 1.3 MiB of local assets and uses your PC for processing. The build includes qpdf and wrapper notices in `frontend/public/licenses/`.

## Conversion checks from M6


Pick files from `tests\fixtures`. The sample Office documents are included in the ZIP.

| Check | Input and action | Expected result |
| --- | --- | --- |
| Word to PDF | Open **Office to PDF** and choose `meeting-notes.docx`. | Two PDF pages. “Project notes” is on the first, “Final review” on the second. |
| Excel to PDF | Use **Process another** and choose `budget.xlsx`. | One page with Desk 125 and Lamp 45. |
| PowerPoint to PDF | Choose `review-slides.pptx`. | Two PDF pages headed “Opening slide” and “Second slide”. |
| PDF to plain text | Choose `preview-sample.pdf`, set Pages to `2,1` and download. | The UTF-8 text contains “Landscape page” before “Portrait page”. A form-feed marks each page boundary. |
| PDF to editable Word text | Use the same PDF and pages `2,1`. Open the DOCX or feed it into **Office to PDF**. | Two sections of editable text in the chosen order, with a Word page break between them. |
| Scanned page | Choose only page `3` in **PDF to plain text**. Then change to `1` and retry. | A message explains that OCR is needed for the scan. The retry exports text from page one. |
| Local execution | In development mode stop FastAPI, keep Vite running, and repeat any of the conversions. | Preview and download still work. The input stays in the tab and the worker. |

- [ ] Run the production build and find all five tools under Convert.
- [ ] Preview and download the three sample Office PDFs. Open one with a PDF reader outside the app.
- [ ] Check text order, Word page breaks, scan handling and the retry in the table.
- [ ] Cancel an Office conversion while it is loading. The file should remain available for another run.

### Conversion limits and local runtime

- Office inputs are unencrypted DOCX, XLSX or PPTX, up to 10 MiB per job. The intake checks the ZIP package, format, part names and sizes, and rejects macros and embedded programs. Limits are 2,000 parts, 20 MiB per expanded part and 40 MiB combined. The engine opens a reconstructed package in memory under a generated internal name. Results must reopen as a PDF of at most 30 MiB and 500 pages.
- The Office runtime uses about 237 MiB of local static assets, with additional working memory during conversion. Allow time for installation and the first run. If the importer stops reporting progress for 35 seconds, the app discards its worker and retries once using the original input. The shared two-minute deadline still applies. Canceling or leaving the tool terminates its worker. Layout depends on the fonts bundled with the engine. Check page breaks, spreadsheet print areas, formulas and complex slides against the source.
- Text exports use the PDF's embedded text in its extraction order. Image-only pages produce a notice. Mixed selections preserve their page boundaries. A selection containing only scans returns an OCR message. DOCX exports preserve text and explicit page breaks. Tables, graphics, columns and styles require manual reconstruction. Limits are approximately 2 million text characters and 40,000 line breaks per run. Preview shows up to 5,000 characters.
- The development and preview servers set the cross-origin isolation headers required by the Office engine. Use the local Vite URL directly. For static hosting, carry forward the COOP, COEP and worker CSP settings from `frontend/vite.config.ts` and serve matching JS, data and WASM assets from the same origin. The current milestone targets local Windows use.
- The versioned Office package, source links, MPL-2.0 text and bundled font notices are identified under `frontend/public/licenses/`. The source ZIP contains the application and lockfile. npm supplies the engine at install time. Public hosting would incur bandwidth for serving the large runtime.

## Organize tools from M5

Use `tests\fixtures\preview-sample.pdf` for the three pages called Portrait, Landscape and Scan below. Scan is the green image-only page. The one-page `appendix.pdf` is in the same folder. Open each download to verify the result.

| Tool | Try this | Expected order |
| --- | --- | --- |
| Extract pages | Select the three-page PDF and enter `3,1`. | Scan, Portrait |
| Duplicate pages | Select page `2` and request one extra copy. | Portrait, Landscape, Landscape, Scan |
| Reverse pages | Select the three-page PDF. | Scan, Landscape, Portrait |
| Insert blank pages | Insert one blank after `2` with **Match adjacent page**. | Portrait, Landscape, blank landscape page, Scan |
| Insert pages from another PDF | Choose the three-page base and the appendix second. Insert after `0`. | Appendix, Portrait, Landscape, Scan |
| Replace pages from another PDF | Use the same two files. Replace base pages `2-3` with `all` from the appendix. | Portrait, Appendix |
| Interleave two PDFs | Use the appendix as the first stack, the three-page file as the second, and choose **Reverse** for the second stack. | Appendix, Scan, Landscape, Portrait |

For two-file tools, the file list labels each position. Use the arrows to change which PDF is the base or first stack. For blank pages, `0` puts the blank first and `end` puts it last. A matching blank inherits the preceding page's media box, crop box and rotation, or the first page's when inserted at the beginning.

## Earlier tools included in this release

Sample files are in the project's `tests\fixtures` directory.

| Tool | Input and settings | What to check after download |
| --- | --- | --- |
| Merge PDFs | Add `preview-sample.pdf` and `appendix.pdf`. Move the appendix earlier. | Four pages, beginning with Appendix. |
| Split a PDF | Choose `preview-sample.pdf`. Set Page groups to `1-2;3`. | Two PDFs, with two pages and one page. Download individually or together as ZIP. Use `each` for one PDF per page. |
| Compress a PDF | Choose `repack-sample.pdf` and process. | A smaller 30-page PDF. Repeating the operation on an already compact file may return the original bytes. The result reports what happened. |
| Rotate pages | Choose the three-page sample, enter `2` and select `90`. | Only the landscape page turns clockwise. |
| Delete pages | Choose the three-page sample and enter `2`. | Two pages remain, the violet portrait page and the green image-only page. |
| Reorder pages | Drag page 3 to the front, use the arrow buttons, or enter `3,1,2`. | The green page appears first. The order must include every original page exactly once. |
| PDF to images | Choose the three-page sample, enter `2,1`, select PNG at 72 DPI. | Two images, 600 × 350 and 432 × 540 pixels, in the requested order. JPEG and other listed resolutions are available. |
| Images to PDF | Select `sample.png` and `sample.jpg`. Put the PNG first. | Two pages with different aspect ratios. Each image fills its page without cropping. |
| Add a watermark | Choose the three-page sample, enter `REVIEW COPY`, select page `1`. | Your text is centered on the first page only. Opacity is adjustable. |
| Add page numbers | Choose the three-page sample, start at `17`, select Right. | Pages read 17, 18 and 19 at the bottom right. |

Ranges are one-based. For tools with a Pages field, use `all`, `2`, or a selection such as `1-3,5`. Page selection excludes duplicates. Split groups are separated with semicolons. Within a group, pages follow the order you enter.

## REST catalog and AI jobs

These examples use the two-terminal development API on 8000. For the compiled profile, substitute port 5173 in the URLs.

```powershell
(Invoke-RestMethod 'http://127.0.0.1:8000/api/v1/tools').Count
Invoke-RestMethod 'http://127.0.0.1:8000/api/v1/ai/tools/ai-chat' | ConvertTo-Json -Depth 6
```

The schema is at `/api/v1/openapi.json`. Browser-only tool descriptors remain at `GET /api/v1/pdf/{tool-id}`. AI descriptors are at `GET /api/v1/ai/tools/{tool-id}`.

| Method and path under `/api/v1/ai` | Behavior |
| --- | --- |
| `GET /status` | Check Ollama and the two model tags. |
| `POST /jobs` | Submit JSON containing mode, selected pages with page numbers and text, and the mode-specific question or language. Returns 202 with an opaque ID. |
| `GET /jobs/{id}/events` | Server-sent progress followed by the final result or a safe error message. |
| `GET /jobs/{id}` | Current status and result for CLI polling. |
| `DELETE /jobs/{id}` | Cancel pending work and release the stored result. |

Example from PowerShell with both models installed:

```powershell
$base = 'http://127.0.0.1:8000/api/v1/ai/jobs'
$payload = @{ mode='chat'; question='When does the lab open?'; pages=@(@{page=2; text='The lab opens at 9 AM.'}) } | ConvertTo-Json -Depth 4
$job = Invoke-RestMethod -Method Post -Uri $base -ContentType application/json -Body $payload
curl.exe -N "$base/$($job.id)/events"
Invoke-RestMethod -Method Delete -Uri "$base/$($job.id)"
```

## Implementation and limits

| Path | Role |
| --- | --- |
| `frontend/modules/tools/manifests/{category}/*.json` | One definition per tool. Sets its name, category, input type, file count, limits, options and defaults. |
| `frontend/modules/tools/registry.ts` | Discovers manifests for the directory, dashboard and tool routes. |
| `frontend/modules/tools/ToolPage.tsx` and `components/` | Shared intake, file ordering, generated settings, progress, cancel, preview, downloads and reset. |
| `frontend/modules/tools/engines/` | Separate page operations, text marks, image conversion, range parsing and output validation. |
| `frontend/modules/ocr/` and `frontend/modules/images/` | OCR session, searchable text layer placement and worker-based image transformations. |
| `frontend/modules/tools/jobs.ts` | Dispatch, progress reporting, worker cancellation and bundle creation. |
| `frontend/modules/preview/` | M3 reader and version-matched local PDF.js worker resources. |
| `backend/api/tools.py` | Read-only routes and OpenAPI descriptions generated from the same manifests. |
| `backend/engines/` | Local Ollama protocol, in-memory retrieval and citation checking under `ai/`. |
| `backend/tests/`, `tests/` | API contract checks, Playwright UI tests and independent inspection of downloaded PDFs, images and ZIPs. |

- **Privacy and recovery.** The 35 browser tools process documents in tab memory. AI transfers the selected text to the local backend as described above. Changing inputs or settings clears the previous result. Leaving the tool cancels its active job. Downloaded files remain available on your PC. Single-operation browser jobs outside Batch and Workflows have a two-minute deadline.
- **Processing limits.** Each job accepts up to 30 MiB of combined input and 500 pages. Merge supports 2–12 files. Images to PDF supports 1–12 images. Insert pages from another PDF, Replace pages from another PDF and Interleave two PDFs each take two files. Office to PDF takes one Office file. Image Studio and image OCR take one PNG or JPEG. Batch and Workflows accept 1–12 PDFs. The other tools take a single PDF. Each Organize PDF output is capped at 500 pages. A split or image export can produce up to 100 output files, 30 MiB each and 64 MiB combined. Smaller batches can be run repeatedly. Image import accepts PNG and common JPEG formats up to 20 megapixels and 12,000 pixels per side. PDF image export is bounded to 12 megapixels and 8,192 pixels per side. Choose a lower DPI for large pages.
- **Compression.** Lossless structural repacking keeps text and image streams. Existing optimized scans may have little room for savings. The tool compares byte sizes and returns the original file when it is already as small or smaller.
- **Output behavior.** The app validates PDF page counts and decodes exported images to check their dimensions. Page-copy operations target static documents. Bookmarks, PDF tags, document-level attachments and interactive features may be lost when copying pages into a new document. Page-copy tools reject active form fields. Modified PDFs can invalidate existing digital signatures. Unlock opens an encrypted PDF with its password. Use an unencrypted input for the other processing tools. The separate Preview page continues to open password-protected files with their password. Use a dedicated redaction workflow for confidential content.
- **Rendering.** Export uses the M3 local PDF.js renderer. Its inherited 32-megapixel limit for embedded source images can omit exceptionally large images. Images to PDF embeds PNG transparency and normalizes JPEG orientation. The PDF page size assumes 96 input pixels per inch. The text watermark uses Helvetica's Western European character set.
- **Licensing and cost.** PDF writing uses pdf-lib (MIT), PDF rendering uses PDF.js (Apache-2.0), and ZIP packaging uses fflate (MIT). Builds include generated third-party notices and the PDF.js asset notices. No account, paid API or hosted compute is needed for these operations.

## Automated browser checks

Stop any existing server on port 5173. Open PowerShell in the project root and run the acceptance suite. The runner starts and stops the compiled app automatically.

```powershell
Set-Location "$env:USERPROFILE\Projects\PDF-MASTER-1000X-M12"
.\.venv\Scripts\python.exe -m pip install -r .\tests\requirements.txt
.\.venv\Scripts\python.exe -m playwright install chromium
# Optional, enable when both Ollama models are installed
# $env:PDF_MASTER_LIVE_AI = '1'
.\.venv\Scripts\python.exe .\deploy\test_local.py
```

The tests download actual outputs and check them with independent PDF, image and ZIP readers. The conversion checks inspect real DOCX, XLSX and PPTX exports, Word round trips, text page order, cancel/retry, rejected inputs and scan handling. They also check edited duplicates, blank-page geometry, unequal stacks, range replacement and page-count limits. Earlier checks cover page order, rotation, custom number placement, watermark text, compact-file fallback, image pixels, dimensions, cancel/retry and processing with API requests blocked.
"# PDF-MASTER" 
