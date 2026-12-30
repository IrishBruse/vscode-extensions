import { describe, expect, it } from "vite-plus/test";
import { parseJustDump, parseJustDumpJson } from "./parseJustDump";

describe("parseJustDump", () => {
    it("lists public recipes with docs, signatures, and groups", () => {
        const parsed = parseJustDump({
            recipes: {
                build: {
                    name: "build",
                    namepath: "build",
                    doc: "Build the project.",
                    private: false,
                    parameters: [],
                    attributes: [],
                },
                test: {
                    name: "test",
                    namepath: "test",
                    doc: "Run tests with a filter.",
                    private: false,
                    parameters: [{ name: "filter", kind: "singular", default: "" }],
                    attributes: [],
                },
                deploy: {
                    name: "deploy",
                    namepath: "deploy",
                    doc: "Required arg.",
                    private: false,
                    parameters: [{ name: "env", kind: "singular", default: null }],
                    attributes: [],
                },
                secret: {
                    name: "secret",
                    namepath: "secret",
                    doc: "Private helper.",
                    private: true,
                    parameters: [],
                    attributes: ["private"],
                },
                lint: {
                    name: "lint",
                    namepath: "lint",
                    doc: null,
                    private: false,
                    parameters: [],
                    attributes: [{ group: "ci" }],
                },
            },
            modules: {
                foo: {
                    recipes: {
                        hello: {
                            name: "hello",
                            namepath: "foo::hello",
                            doc: "Nested recipe.",
                            private: false,
                            parameters: [],
                            attributes: [],
                        },
                    },
                    modules: {},
                },
            },
        });

        expect(parsed).toEqual({
            kind: "ok",
            recipes: [
                {
                    namepath: "build",
                    doc: "Build the project.",
                    signature: "build",
                    groups: [],
                    requiredParams: [],
                },
                {
                    namepath: "deploy",
                    doc: "Required arg.",
                    signature: "deploy env",
                    groups: [],
                    requiredParams: ["env"],
                },
                {
                    namepath: "foo::hello",
                    doc: "Nested recipe.",
                    signature: "foo::hello",
                    groups: [],
                    requiredParams: [],
                },
                {
                    namepath: "lint",
                    doc: undefined,
                    signature: "lint",
                    groups: ["ci"],
                    requiredParams: [],
                },
                {
                    namepath: "test",
                    doc: "Run tests with a filter.",
                    signature: 'test filter=""',
                    groups: [],
                    requiredParams: [],
                },
            ],
        });
    });

    it("rejects invalid JSON", () => {
        expect(parseJustDumpJson("{")).toEqual({
            kind: "invalid",
            message: "just dump was not valid JSON",
        });
    });
});
