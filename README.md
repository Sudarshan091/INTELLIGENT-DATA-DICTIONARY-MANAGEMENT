# Intelligent Data Dictionary Management

![Intelligent Data Dictionary app screenshot](assets/app-screenshot.jpg)

## Demo Screenshots

![Ask the data agent demo](assets/demo-agent.jpg)

![Masked dataset preview demo](assets/demo-preview.jpg)

![Data lineage demo](assets/demo-lineage.jpg)

A local browser app for profiling datasets and generating contextual metadata:

- Column definitions, semantic types, risk flags, and quality indicators
- Relationship detection across related tables
- Lineage and governance summaries
- Natural-language querying over the generated dictionary
- Column search, risk/type filters, and PII-only discovery
- Quality rule recommendations and masked row previews
- Owner/domain/certification controls with refresh change history
- SQL starter queries for profiling, masking, joining, and monitoring
- Metadata export as JSON

## Run

Open `index.html` in a browser, or serve the folder with any static web server.

The app is dependency-free and runs fully client-side. Use **Sample** to load the included multi-table workspace, or paste/upload CSV or JSON rows and select **Analyze**.

## Notes

The current agent uses transparent local heuristics so the experience works without an API key. A production version can swap the `generateAgentAnswer`, `inferDefinition`, and profiling helpers in `app.js` with calls to a governed model service while keeping the same UI and metadata contract.
