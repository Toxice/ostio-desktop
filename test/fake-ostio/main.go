// A stand-in for `ostio` and, under the name claude, for an agent. The end-to-end test builds it.
package main

import (
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
)

func main() {
	args := strings.Join(os.Args[1:], " ")
	if strings.HasPrefix(filepath.Base(os.Args[0]), "claude") {
		fmt.Println("FAKE CLAUDE")
		io.Copy(io.Discard, os.Stdin)
		return
	}
	file := os.Getenv("OSTIO_FAKE_STATE")
	data, _ := os.ReadFile(file)
	state := strings.TrimSpace(string(data))
	set := func(s string) {
		if err := os.WriteFile(file, []byte(s), 0o600); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
	}
	switch args {
	case "version":
		fmt.Println("ostio 0.6.1")
	case "setup --status":
		if state == "broken" {
			state = "off"
		}
		fmt.Printf(`[{"id":"claude","name":"Claude Code","state":%q,"folder":"/plugins/claude","commands":["claude plugin install ostio@ostio"],"note":"","after":"Restart the Claude Code sessions that are open.","problem":""}]`, state)
	case "setup --agent claude --yes":
		if state == "broken" {
			set("off") // the next try works
			fmt.Fprintln(os.Stderr, "failed: claude plugin install")
			os.Exit(1)
		}
		set("on")
	case "setup --agent claude --remove --yes":
		set("off")
	default:
		fmt.Fprintln(os.Stderr, "unexpected:", args)
		os.Exit(2)
	}
}
