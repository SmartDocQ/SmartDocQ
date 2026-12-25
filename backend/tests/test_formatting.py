from utils.formatting import format_response


def test_format_response_preserves_markdown_structures():
    raw = (
        "\n\n"
        "## 1. Title\n\n"
        "Some **bold** text.\n\n\n\n"
        "---\n\n"
        "| Feature | Status |\n"
        "| --- | --- |\n"
        "| Markdown | Ready |\n\n"
        "    def hello():\n"
        "        return 'world'\n\n\n"
    )
    expected = (
        "## 1. Title\n\n"
        "Some **bold** text.\n\n"
        "---\n\n"
        "| Feature | Status |\n"
        "| --- | --- |\n"
        "| Markdown | Ready |\n\n"
        "    def hello():\n"
        "        return 'world'"
    )
    assert format_response(raw) == expected
