<#
.SYNOPSIS
    Builds the Medieval Fantasy Adventure rulebook PDF.

.DESCRIPTION
    Markdown prose in src/ is converted to Typst by pandoc; spells, monsters
    and tables are read straight out of the YAML in data/ by the Typst
    template. Typst then lays the whole thing out.

        src/*.md   --pandoc-->  build/generated/*.typ  --.
        data/*.yaml  ------------------------------------+--typst--> build/MFA.pdf
        template/*.typ  ---------------------------------'

    Nothing under build/ is committed. The PDF is published by attaching it
    to a tagged release; see -Release.

.PARAMETER Watch
    Rebuild continuously as files change — prose in src/, data in data/ and
    the template alike. Best paired with a PDF viewer that reloads on change.

    Two things have to watch for this to work. `typst watch` only sees files
    Typst itself reads, which does not include src/*.md: those are pandoc's
    input, and pandoc has already finished by then. So -Watch also starts a
    child process that re-converts changed chapters.

.PARAMETER Draft
    Stamp every page with a DRAFT watermark.

.PARAMETER Clean
    Delete build/ and exit.

.PARAMETER Gaps
    Report headings that have no content yet, then exit.

.PARAMETER Release
    Build without the watermark and name the PDF after the given version,
    e.g. -Release v0.2.0 produces build/MFA-v0.2.0.pdf.

.EXAMPLE
    ./build.ps1
    ./build.ps1 -Watch
    ./build.ps1 -Release v0.2.0
#>

[CmdletBinding()]
param(
    [switch]$Watch,
    # Internal: the src/ half of -Watch, run in a child process.
    [switch]$WatchSourcesOnly,
    [int]$ParentPid,
    [switch]$Draft,
    [switch]$Clean,
    [switch]$Gaps,
    [string]$Release,
    [string]$Title = 'Medieval Fantasy Adventure',
    [string]$Subtitle = 'A low-magic, high-fantasy tabletop roleplaying game'
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$RulesDir = $PSScriptRoot
$SrcDir = Join-Path $RulesDir 'src'
$BuildDir = Join-Path $RulesDir 'build'
$GenDir = Join-Path $BuildDir 'generated'
$Template = Join-Path $RulesDir 'template/book.typ'
$ToolsDir = Join-Path $RulesDir 'tools'

# Typst is pre-1.0 and its syntax still shifts between minor versions. Pin it
# so a surprise upgrade cannot silently change the layout.
$RequiredTypst = '0.15'

function Assert-Tool {
    param([string]$Name, [string]$InstallHint)
    if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
        throw "$Name was not found on PATH. Install it with: $InstallHint"
    }
}

function Invoke-Clean {
    if (Test-Path $BuildDir) {
        Remove-Item $BuildDir -Recurse -Force
        Write-Host "removed $BuildDir"
    }
    else {
        Write-Host 'nothing to clean'
    }
}

function Get-Chapters {
    Get-ChildItem -Path $SrcDir -Filter '*.md' -File |
        Where-Object { $_.BaseName -match '^\d' } |
        Sort-Object Name
}

# Converts every chapter to Typst and writes the include list the template
# reads, so adding a file to src/ is all it takes to add a chapter.
function Build-Generated {
    New-Item -ItemType Directory -Force -Path $GenDir | Out-Null

    $includes = foreach ($chapter in Get-Chapters) {
        $target = Join-Path $GenDir "$($chapter.BaseName).typ"

        # Skip chapters whose source has not changed since the last build.
        if ((Test-Path $target) -and
            ((Get-Item $target).LastWriteTimeUtc -gt $chapter.LastWriteTimeUtc)) {
        }
        else {
            # -join keeps this a single string: the rewrites below use
            # [regex]::Replace, which would otherwise flatten pandoc's line
            # array into one space-separated line.
            $typst = (& pandoc $chapter.FullName `
                    --from=markdown `
                    --to=typst `
                    --wrap=preserve) -join "`n"
            if ($LASTEXITCODE -ne 0) { throw "pandoc failed on $($chapter.Name)" }

            # Image paths in src/*.md are written relative to src/ so that
            # GitHub's Markdown preview resolves them. Typst resolves them
            # relative to the generated file, so rewrite them to be
            # root-absolute (the Typst root is Rules/).
            $typst = $typst -replace 'image\("(?:\.\./)*assets/', 'image("/assets/'

            # Pandoc derives fixed percentage column widths from the Word
            # document's page geometry, which is meaningless once the text is
            # in a narrower two-column layout — cells end up hyphenated to
            # shreds. Drop them and let Typst size columns to their content.
            $typst = [regex]::Replace($typst, 'columns:\s*\(((?:\s*\d+(?:\.\d+)?%\s*,?)+)\)', {
                    param($m)
                    $count = ($m.Groups[1].Value -split '%').Where({ $_.Trim() -match '\d' }).Count
                    "columns: $count"
                })

            # A `#wide-next` marker in the source makes the table that
            # follows span both columns. Pandoc passes the marker through
            # verbatim and emits every table in the same shape, so the pair
            # can be rewritten into a #wide() call here rather than asking
            # writers to hand-write Typst around their tables.
            $typst = [regex]::Replace(
                $typst,
                '#wide-next\s*\n+#(figure\(\s*\n\s*align\(center\)\[#table\((?:.|\n)*?\n\s*, kind: table\s*\n\s*\))',
                '#wide($1)')

            # Typst evaluates each included file as its own module, so a
            # chapter cannot see anything defined in book.typ. Give it the
            # prelude explicitly.
            $preamble = @(
                "// GENERATED from src/$($chapter.Name) -- do not edit."
                '#import "/template/prelude.typ": *'
                ''
            ) -join "`n"
            Set-Content -Path $target -Value "$preamble`n$typst" -Encoding utf8NoBOM
        }

        "#include `"/build/generated/$($chapter.BaseName).typ`""
    }

    $header = @(
        '// GENERATED by build.ps1 -- do not edit.'
        '// Chapter order follows the numeric prefix on the files in Rules/src/.'
        ''
    )
    # Only rewrite when the list actually changes. Touching this file on
    # every pass would make `typst watch` recompile in a loop.
    $chaptersPath = Join-Path $GenDir 'chapters.typ'
    $wanted = ($header + $includes) -join "`n"
    $current = if (Test-Path $chaptersPath) { (Get-Content $chaptersPath -Raw) -replace "`r`n", "`n" } else { '' }
    if ($current.TrimEnd("`n") -ne $wanted.TrimEnd("`n")) {
        Set-Content -Path $chaptersPath -Value $wanted -Encoding utf8NoBOM
    }
}

# `typst watch` only watches what Typst itself reads: the template, the YAML
# in data/, and the generated chapters. It never sees src/*.md, because
# pandoc converts those and pandoc is not running any more. This loop is the
# missing half — it re-converts changed chapters, which then makes Typst
# notice. Run in a child process alongside the watch so both stay live.
function Watch-Sources {
    param([int]$ParentPid)
    Write-Host 'watching src/ for changes...' -ForegroundColor DarkGray
    while ($true) {
        # Stop when the build that started this one is gone, so a hard kill
        # of the parent does not leave this running forever.
        if ($ParentPid -and -not (Get-Process -Id $ParentPid -ErrorAction SilentlyContinue)) {
            return
        }
        try {
            Build-Generated
        }
        catch {
            # A half-saved file can make pandoc fail; report it and keep
            # watching rather than dropping out of the loop.
            Write-Warning $_.Exception.Message
        }
        Start-Sleep -Milliseconds 400
    }
}

function Invoke-Typst {
    param([string]$Output, [bool]$IsDraft, [string]$Version)

    $typstArgs = @(
        if ($Watch) { 'watch' } else { 'compile' }
        '--root', $RulesDir
        '--input', "draft=$($IsDraft.ToString().ToLower())"
        '--input', "title=$Title"
        '--input', "subtitle=$Subtitle"
    )
    if ($Version) { $typstArgs += @('--input', "version=$Version") }
    $typstArgs += @($Template, $Output)

    if (-not $Watch) {
        & typst @typstArgs
        if ($LASTEXITCODE -ne 0) { throw 'typst failed' }
        return
    }

    # Watch mode needs both halves running: this process runs `typst watch`
    # in the foreground so its output stays visible, and a child process
    # re-converts src/*.md whenever it changes.
    $hostExe = (Get-Process -Id $PID).Path
    $sources = Start-Process -FilePath $hostExe -PassThru -WindowStyle Hidden `
        -ArgumentList @(
            '-NoProfile', '-File', $PSCommandPath,
            '-WatchSourcesOnly', '-ParentPid', $PID
        )
    try {
        & typst @typstArgs
    }
    finally {
        if ($sources -and -not $sources.HasExited) {
            Stop-Process -Id $sources.Id -Force -ErrorAction SilentlyContinue
        }
    }
}

# ------------------------------------------------------------------ dispatch

if ($WatchSourcesOnly) { Watch-Sources -ParentPid $ParentPid; return }

if ($Clean) { Invoke-Clean; return }

if ($Gaps) {
    Assert-Tool 'python' 'https://www.python.org/downloads/'
    & python (Join-Path $ToolsDir 'find_gaps.py') $SrcDir
    return
}

Assert-Tool 'pandoc' 'winget install JohnMacFarlane.Pandoc'
Assert-Tool 'typst'  'winget install Typst.Typst'

$typstVersion = (& typst --version) -replace '^typst\s+', ''
if (-not $typstVersion.StartsWith($RequiredTypst)) {
    Write-Warning "expected Typst $RequiredTypst.x but found $typstVersion; layout may differ"
}

$isDraft = [bool]$Draft
$outputName = 'MFA.pdf'
$version = $null

if ($Release) {
    $isDraft = $false
    $version = $Release
    $outputName = "MFA-$Release.pdf"
}
elseif ($Draft) {
    $version = 'draft'
}

$output = Join-Path $BuildDir $outputName

Build-Generated
Invoke-Typst -Output $output -IsDraft $isDraft -Version $version

if (-not $Watch) {
    $size = [math]::Round((Get-Item $output).Length / 1MB, 2)
    Write-Host "built $output ($size MB)" -ForegroundColor Green
    if ($Release) {
        Write-Host ''
        Write-Host 'To publish this build:' -ForegroundColor Cyan
        Write-Host "  git tag -a $Release -m 'Rules $Release'"
        Write-Host "  git push origin $Release"
        Write-Host "  gh release create $Release `"$output`" --title `"Rules $Release`""
    }
}
