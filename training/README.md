# Open Video Studio AI training

This directory defines the safe data path for improving script planning and natural Tamil localization. It is not a license to scrape the open internet. Only include public-domain, properly licensed, owned, user-consented, or synthetic-and-reviewed material.

## Dataset format

Store UTF-8 JSONL records using `dataset.schema.json`. Each record must include its task, languages, input, output, license, and split. Licensed records must retain a source URL and rights-holder information where applicable. Never include passwords, API keys, private user content without consent, or raw copyrighted text without a commercial-use license.

Validate a dataset before upload:

```bash
python3 training/validate_dataset.py training/examples/tamil_localization.example.jsonl
```

The example file is synthetic demonstration data only; it is not a production corpus.

## Recommended build order

1. Collect a small, licensed Tamil corpus and obtain explicit rights metadata.
2. Normalize Unicode, remove duplicates, redact personal information, and reject unsafe or low-quality records.
3. Have native Tamil reviewers score naturalness, faithfulness, grammar, pronunciation, and spoken suitability.
4. Keep train, validation, and test data separated by source so near-duplicates cannot leak across splits.
5. Start with retrieval-augmented examples and prompt templates for fast iteration.
6. Fine-tune only after the evaluation set demonstrates a repeatable gap; keep a base-model fallback.
7. Compare Sarvam, ElevenLabs, and any future providers using the same held-out Tamil test set.

## Target tasks

- Natural English-to-Tamil localization
- Colloquial, formal, documentary, and storytelling styles
- Scene-plan generation with continuity
- Subtitle rewriting and timing-friendly sentence boundaries
- Names, places, technical terms, and pronunciation hints
- Safety and factuality checks

## Production gates

A dataset or model release must have a license manifest, reviewer sign-off, contamination check, safety review, cost estimate, rollback path, and a held-out Tamil evaluation report. Do not deploy a fine-tuned model merely because it scores well on examples copied from its training data.
