/** Agent text: code blocks kept verbatim, diff blocks coloured line by line (the agents' ASCII tables). */
export function Rich({ text }: { text: string }) {
  const parts = text.split(/```/);
  return (
    <div className="rich">
      {parts.map((p, i) => {
        if (i % 2 === 0) return p.trim() ? <p key={i}>{p.trim()}</p> : null;
        const nl = p.indexOf("\n");
        const lang = nl >= 0 ? p.slice(0, nl).trim() : "";
        const code = (nl >= 0 ? p.slice(nl + 1) : p).replace(/\n$/, "");
        return (
          <pre key={i}>
            {lang === "diff"
              ? code.split("\n").map((l, j) => (
                  <span
                    key={j}
                    className={
                      l[0] === "+"
                        ? "d-add"
                        : l[0] === "-"
                          ? "d-del"
                          : l[0] === "!"
                            ? "d-warn"
                            : l[0] === "#"
                              ? "d-dim"
                              : ""
                    }
                  >
                    {l || " "}
                    {"\n"}
                  </span>
                ))
              : code}
          </pre>
        );
      })}
    </div>
  );
}
