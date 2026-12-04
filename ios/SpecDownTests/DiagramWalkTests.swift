import XCTest
@testable import Specdown

final class DiagramWalkTests: XCTestCase {
    private let nodes = ["s", "a", "b", "z"].map { ["id": $0, "label": $0.uppercased()] }
    private func edge(_ id: String, _ from: String, _ to: String, _ label: String = "") -> [String: String] {
        ["id": id, "from": from, "to": to, "label": label]
    }
    private func request(_ edges: [[String: String]], previous: [String] = [], question: String = "Which way?") -> DiagramWalkRequest? {
        DiagramWalkRequest(["sessionId": "chart:1", "graph": ["nodes": nodes, "edges": edges],
                            "question": question, "selectedNodeId": "s", "previousEdgeIds": previous])
    }

    func testMatchesTheBranchAndOnlyStartsFromSelectedOrPriorEndpoints() throws {
        let r = try XCTUnwrap(request([edge("sa", "s", "a", "true"), edge("sb", "s", "b", "false"),
                                       edge("az", "a", "z"), edge("zs", "z", "s")], previous: ["sa"]))
        XCTAssertEqual(r.lookup(anchor: "selected", direction: "outgoing", branch: "FALSE", destination: "")?.edges, ["sb"])
        XCTAssertEqual(r.lookup(anchor: "A", direction: "outgoing", branch: "", destination: "")?.edges, ["az"])
        XCTAssertEqual(r.lookup(anchor: "selected", direction: "incoming", branch: "", destination: "")?.edges, ["zs"])
        XCTAssertNil(r.lookup(anchor: "B", direction: "outgoing", branch: "", destination: ""))
        XCTAssertNil(r.lookup(anchor: "selected", direction: "outgoing", branch: "timeout", destination: ""))
    }

    func testContinuationRequiresAUniquePreviousEndpoint() throws {
        let edges = [edge("sa", "s", "a"), edge("sb", "s", "b"), edge("az", "a", "z")]
        let q = "Where does it go from there?"
        let r = try XCTUnwrap(request(edges, previous: ["sa"], question: q))
        XCTAssertEqual(r.lookup(anchor: "selected", direction: "outgoing", branch: "", destination: "")?.edges, ["az"])
        let ambiguous = try XCTUnwrap(request(edges, previous: ["sa", "sb"], question: q))
        XCTAssertNil(ambiguous.lookup(anchor: "selected", direction: "outgoing", branch: "", destination: ""))
    }

    func testPathOrderingAndAmbiguousPaths() throws {
        let first = [edge("sa", "s", "a"), edge("az", "a", "z")]
        XCTAssertEqual(request(first)?.lookup(anchor: "selected", direction: "path", branch: "", destination: "Z")?.edges, ["sa", "az"])
        XCTAssertNil(request(first + [edge("sb", "s", "b"), edge("bz", "b", "z")])?.lookup(
            anchor: "selected", direction: "path", branch: "", destination: "Z"))
        XCTAssertNil(request(first + [edge("parallel", "s", "a")])?.lookup(
            anchor: "selected", direction: "path", branch: "", destination: "Z"))
    }

    func testRejectsUnknownEndpointsOrHistoryAndDuplicateEdgeIdentities() {
        XCTAssertNil(request([edge("ss", "s", "unknown")]))
        XCTAssertNil(request([edge("sa", "s", "a")], previous: ["old"]))
        XCTAssertNil(request([edge("sa", "s", "a"), edge("sa", "s", "b")]))
    }
}
